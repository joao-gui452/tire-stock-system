# Colocar o sistema no ar

Guia para publicar o sistema na VPS, que é a mesma da Sirius. Siga na ordem. Os comandos são para copiar; troque só o que está em `MAIUSCULAS`.

## Como fica

```
navegador --https--> Cloudflare --túnel--> Traefik (já existe na VPS) --> site  (Next.js)
                                                                     --> API   (Fastify) --> Postgres
```

- **Traefik** é o porteiro: olha o domínio pedido e entrega ao container certo. É o mesmo da Sirius.
- **O HTTPS fica na Cloudflare**, como na Sirius. O nosso sistema não cuida de certificado.
- **O Postgres não abre porta nenhuma**: só a API e os scripts de operação chegam nele.
- São dois endereços: um do site e um da API. Os dois precisam ser do **mesmo domínio** (`app.meudominio.com.br` e `api.meudominio.com.br`), senão o navegador não guarda o login.

Estes nomes são só nossos e não batem com os da Sirius:

| O quê | Nome |
|---|---|
| Projeto do Compose | `borracharia-prod` |
| Containers | `borracharia-prod-db`, `-migracao`, `-api`, `-web` |
| Volume com os dados | `borracharia-prod_pg_data` |
| Rede interna | `borracharia-prod_interna` |
| Rotas do Traefik | `borracharia-api`, `borracharia-web` |

## 1. O que decidir antes

1. **Domínio.** Um `.com.br` se compra no registro.br. Use subdomínios de um nível só (`app.` e `api.`): o certificado gratuito da Cloudflare não cobre `api.loja.meudominio.com.br`.
2. **Conta da Cloudflare.** O domínio precisa estar na **mesma conta** em que está o túnel da VPS (a da Sirius), porque o túnel só atende domínios da própria conta. Se outra pessoa administra essa conta ou a VPS, combine com ela antes.
3. **Onde guardar os backups fora da VPS.** É opcional para começar, mas sem isso um defeito no disco da VPS leva tudo.

## 2. Conferir a VPS

Entre na VPS e rode. Nada aqui altera coisa alguma.

```bash
free -h          # memória: olhe a coluna "available"
df -h /          # disco: olhe "Avail"
docker compose version
```

| Recurso | Quanto o sistema usa | O que ter livre |
|---|---|---|
| Memória, funcionando | perto de 150 MB no ensaio; os limites somam 1,3 GB | 1,5 GB |
| Memória, durante o build | não medido; o build do Next é a parte pesada | 2 GB por segurança |
| Disco | cerca de 700 MB por versão, mais o cache do build | 5 GB |

Com pouca memória, faça o build no seu PC (seção 9).

Agora as colisões:

```bash
# Não pode aparecer nada (na primeira vez):
docker ps -a --filter name=borracharia
docker volume ls --filter name=borracharia

# Rotas que já existem no Traefik. Não pode haver nenhuma "borracharia-":
docker ps -q | xargs docker inspect --format '{{json .Config.Labels}}' | grep -o 'traefik.http.routers.[^.]*' | sort -u

# A rede do Traefik tem que existir. ANOTE a faixa que aparecer (ex.: 172.18.0.0/16):
docker network inspect proxy-net --format '{{range .IPAM.Config}}{{.Subnet}} {{end}}'
```

## 3. Baixar o projeto e preencher o `.env`

O repositório é privado, então a VPS precisa de uma chave de leitura. Gere com `ssh-keygen -t ed25519 -f ~/.ssh/borracharia -N ""` e cole o conteúdo de `~/.ssh/borracharia.pub` em GitHub > repositório > Settings > Deploy keys, sem permissão de escrita.

```bash
sudo mkdir -p /opt/services/borracharia && sudo chown "$USER": /opt/services/borracharia
git clone -c core.sshCommand="ssh -i ~/.ssh/borracharia" git@github.com:joao-gui452/tire-stock-system.git /opt/services/borracharia
cd /opt/services/borracharia
cp .env.production.example .env && chmod 600 .env
```

Gere três segredos, rodando este comando três vezes:

```bash
openssl rand -hex 32
```

Abra o arquivo (`nano .env`) e preencha:

| Variável | Valor |
|---|---|
| `SITE_HOST` e `API_HOST` | os dois endereços, sem `https://` |
| `PROXIES_CONFIAVEIS` | a faixa anotada na seção 2 |
| `POSTGRES_PASSWORD` | primeiro segredo |
| `JWT_ACCESS_SECRET` | segundo segredo |
| `JWT_REFRESH_SECRET` | terceiro segredo |

Guarde uma cópia do `.env` no seu gerenciador de senhas. Ele não vai para o git.

Crie a pasta dos backups:

```bash
sudo mkdir -p /backup/borracharia && sudo chown "$USER": /backup/borracharia && chmod 700 /backup/borracharia
```

Confira a configuração. Se não imprimir nada, está certa; se faltar algo, a mensagem diz qual variável.

```bash
docker compose config --quiet
```

## 4. Primeiro deploy

```bash
scripts/ops/deploy.sh
```

O script constrói as imagens, sobe o banco, aplica as migrations e só então sobe a API e o site. **Se a migration falhar, ele para ali.** No fim aparece `versão XXXX no ar`.

Teste de dentro da VPS, antes de abrir para a internet:

```bash
curl -s -H "Host: API_HOST" http://127.0.0.1/health                            # {"status":"ok"}
curl -s -o /dev/null -w '%{http_code}\n' -H "Host: SITE_HOST" http://127.0.0.1/login   # 200
```

## 5. Colocar os dados

**Não configure o DNS ainda.** O banco do seu PC tem a senha de desenvolvimento do dono, que está escrita no repositório. Ela precisa ser trocada antes de o site ficar público.

### Opção A: levar o que já está no seu PC

No **seu PC**, gere o arquivo e copie para a VPS:

```bash
umask 077
docker exec borracharia-postgres pg_dump -Fc -U borracharia borracharia > ~/borracharia-inicial.dump
scp ~/borracharia-inicial.dump USUARIO@VPS:/backup/borracharia/
```

Na **VPS**, restaure num banco novo. O script nunca escreve por cima de um banco que já existe.

```bash
cd /opt/services/borracharia
scripts/ops/restaurar-postgres.sh --novo-banco borracharia_dados /backup/borracharia/borracharia-inicial.dump
```

Ele mostra a quantidade de produtos, movimentos, vendas e clientes. Compare com o que você vê no sistema do seu PC. Se bater, passe a usar esse banco:

```bash
nano .env                # mude para POSTGRES_DB=borracharia_dados
docker compose up -d
```

Daqui em diante lance tudo na VPS: o que for lançado no PC depois do `pg_dump` não vai junto. Apague os dois arquivos `borracharia-inicial.dump` (PC e VPS) quando tudo estiver conferido; eles têm dados de clientes.

### Opção B: começar vazio

Preencha `SEED_DONO_NOME`, `SEED_DONO_EMAIL` e `SEED_DONO_SENHA` no `.env` e rode:

```bash
docker compose run --rm borracharia-seed
```

Depois apague a senha do `.env`.

### Trocar a senha do dono (obrigatório na opção A)

```bash
scripts/ops/trocar-senha.sh dono@borracharia.local "Senha definitiva de produção"
```

A senha é digitada na hora e não aparece na tela. A troca encerra as sessões abertas e fica na auditoria.

Veja se existe mais algum usuário que veio do PC. Se existir, troque a senha dele também:

```bash
docker compose exec borracharia-db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT email, papel, ativo FROM usuario"'
```

## 6. Abrir para a internet (DNS)

1. Coloque o domínio na Cloudflare (Add a site) e, no registro.br, troque os servidores DNS pelos que ela indicar. Pode levar algumas horas.
2. Descubra o identificador do túnel, na VPS: `cloudflared tunnel list`
3. No painel da Cloudflare, em DNS, crie dois registros:

| Tipo | Nome | Destino | Proxy |
|---|---|---|---|
| CNAME | `app` | `ID-DO-TUNEL.cfargotunnel.com` | ligado |
| CNAME | `api` | `ID-DO-TUNEL.cfargotunnel.com` | ligado |

O túnel da VPS entrega qualquer endereço ao Traefik, segundo a documentação da Sirius. Se os testes da seção 4 passaram e o site público der erro 404, é essa regra que precisa ser conferida.

4. Ligue "Always Use HTTPS" em SSL/TLS > Edge Certificates.

Teste no navegador:

- Abra `https://SITE_HOST`, entre, e **recarregue a página**. Se continuar logado, o cookie está funcionando.
- No celular, **usando o 4G**, erre a senha 6 vezes: deve aparecer aviso de muitas tentativas. No PC da loja o login tem que continuar funcionando. Se o PC também travar, o sistema não está enxergando o IP de cada visitante: confira `PROXIES_CONFIAVEIS` e `CABECALHO_IP_CLIENTE`.

## 7. Backup automático

Faça um agora e prove que ele restaura:

```bash
scripts/ops/backup-postgres.sh
scripts/ops/restaurar-postgres.sh --teste
```

O teste usa um banco temporário, confere e apaga. O banco real não é tocado.

Agende com `crontab -e` (o usuário precisa conseguir rodar `docker`):

```
# Borracharia: backup todo dia às 2h15; teste de restauração aos domingos às 2h45
15 2 * * * /opt/services/borracharia/scripts/ops/backup-postgres.sh >> /backup/borracharia/backup.log 2>&1
45 2 * * 0 /opt/services/borracharia/scripts/ops/restaurar-postgres.sh --teste >> /backup/borracharia/backup.log 2>&1
```

Não há aviso automático de falha. Olhe `tail /backup/borracharia/backup.log` de vez em quando e procure por `ERRO`.

**Cópia fora da VPS.** Instale o `rclone`, rode `rclone config` e crie um destino numa conta sua, não na da Sirius. Prefira um destino do tipo *crypt*, que guarda os arquivos criptografados. Depois preencha no `.env`, por exemplo `BACKUP_REMOTO=meudrive:borracharia-backups`, e rode o backup de novo para conferir.

## 8. Atualizar a versão

```bash
cd /opt/services/borracharia
git pull
scripts/ops/deploy.sh
```

Antes de mexer no banco, o script faz um backup. Se o build, o backup ou a migration falhar, a versão antiga continua no ar.

Mudou só o `.env`? Rode `docker compose up -d`. **Se mudou o domínio, rode o `deploy.sh`**: o endereço da API fica gravado no site durante o build.

### Voltar atrás

```bash
docker image ls borracharia-api                 # versões disponíveis
scripts/ops/deploy.sh --voltar VERSAO
```

Isso volta o programa, não o banco: as migrations já aplicadas ficam. Quase sempre a versão antiga convive com elas. Se não conviver, restaure também o backup feito antes do deploy (seção 10).

### Liberar espaço

Guarde as duas ou três últimas versões e apague as outras **pelo nome**:

```bash
docker image rm borracharia-api:VERSAO borracharia-web:VERSAO
```

Atenção: nunca rode `docker system prune` nem `docker compose down -v`. O primeiro mexe também no que é da Sirius; o segundo **apaga o banco**.

## 9. Fazer o build no PC (se faltar memória na VPS)

O PC e a VPS precisam estar no mesmo commit e ter o mesmo tipo de processador (`uname -m` igual nos dois).

```bash
# no PC, na raiz do projeto, sem alterações pendentes
V=$(git rev-parse --short=12 HEAD)
docker build -f backend/Dockerfile --label borracharia.versao=$V -t borracharia-api:$V .
docker build -f frontend/Dockerfile --label borracharia.versao=$V --build-arg NEXT_PUBLIC_API_URL=https://API_HOST/api/v1 \
  --build-arg NEXT_PUBLIC_FUSO_HORARIO=America/Sao_Paulo -t borracharia-web:$V .
docker save borracharia-api:$V borracharia-web:$V | gzip | ssh USUARIO@VPS 'gunzip | docker load'

# na VPS
git pull && scripts/ops/deploy.sh --sem-build
```

## 10. Restaurar um backup de verdade

Para quando os dados foram perdidos ou estragados. O banco atual é preservado, então dá para desfazer.

```bash
cd /opt/services/borracharia
docker compose stop borracharia-api                 # ninguém lança nada durante a troca
scripts/ops/backup-postgres.sh                      # guarda o estado atual, mesmo ruim
ls /backup/borracharia                              # escolha o arquivo
scripts/ops/restaurar-postgres.sh --novo-banco borracharia_volta1 /backup/borracharia/ARQUIVO.dump
nano .env                                           # POSTGRES_DB=borracharia_volta1
docker compose up -d
```

O que foi lançado depois daquele backup não volta. Para desfazer, ponha o nome antigo em `POSTGRES_DB` e rode `docker compose up -d`.

**A VPS morreu?** Numa máquina nova, com Docker e Traefik: faça as seções 3 e 4 com o `.env` que você guardou, traga o backup de fora e siga os passos acima.

## 11. Quando algo dá errado

```bash
docker compose ps                                   # tudo deve estar "healthy"
docker compose logs --tail 100 borracharia-api
docker stats --no-stream                            # memória de cada container
```

| Sintoma | Causa provável |
|---|---|
| `defina no .env` | falta preencher a variável citada |
| Site abre, mas não entra e o navegador fala em CORS | `SITE_HOST` diferente do endereço usado |
| Site chama o endereço errado da API | o domínio mudou sem novo `deploy.sh` |
| Entra, mas sai ao recarregar a página | site e API em domínios diferentes, ou acesso sem https |
| Todos bloqueados por muitas tentativas | `PROXIES_CONFIAVEIS` errado (a rede do Traefik pode ter sido recriada: refaça a seção 2) |
| 404 do Traefik | container não está `healthy`, ou domínio diferente do `.env` |
| `Bad Gateway` depois de reiniciar a VPS | container fora da rede do Traefik: `docker compose up -d --force-recreate borracharia-api borracharia-web` |

O vigia automático da Sirius (`watchdog.sh`) não acompanha os nossos containers. Eles voltam sozinhos após reiniciar a VPS, mas ninguém avisa se um deles parar.
