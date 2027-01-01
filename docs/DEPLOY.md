# Colocar o sistema no ar

Guia para publicar o sistema em uma VPS que pode ser dividida com outros sistemas. Siga na ordem. Os comandos são para copiar; troque só o que está em `MAIUSCULAS`.

## Como fica

```
navegador --https--> Cloudflare --túnel--> Traefik (já existe na VPS) --> site  (Next.js)
                                                                     --> API   (Fastify) --> Postgres
```

- **Traefik** é o porteiro: olha o domínio pedido e entrega ao container certo. É o mesmo que atende os outros sistemas da VPS.
- **O HTTPS fica na Cloudflare.** O nosso sistema não cuida de certificado.
- **O Postgres não abre porta nenhuma**: só a API e os scripts de operação chegam nele. A API usa um usuário limitado, que não apaga tabela nem altera o livro de estoque.
- São dois endereços: `borracharia.exemplo.com.br` (site) e `api-borracharia.exemplo.com.br` (API). Os dois precisam ser do **mesmo domínio**, senão o navegador não guarda o login.
- **O domínio pode ser dividido com outro sistema.** Por isso o cookie de login só vale no endereço da API, e a API só aceita pedido vindo do endereço do site. Um problema no outro sistema não dá acesso aqui, nem o contrário.

Estes nomes são só nossos e não devem bater com os de outros sistemas da VPS:

| O quê | Nome |
|---|---|
| Projeto do Compose | `borracharia-prod` |
| Containers | `borracharia-prod-db`, `-migracao`, `-api`, `-web` |
| Volume com os dados | `borracharia-prod_pg_data` |
| Rede interna | `borracharia-prod_interna` |
| Rotas do Traefik | `borracharia-api`, `borracharia-web` |

## 1. O que decidir antes

1. **Endereços.** O guia usa os dois subdomínios de exemplo acima: troque pelos seus. Mantenha um nível só (`api-loja.`, e não `api.loja.`): o certificado gratuito da Cloudflare não cobre dois.
2. **Conta da Cloudflare.** Os registros vão na conta em que está o túnel da VPS. Se outra pessoa administra essa conta ou a VPS, combine com ela antes.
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

Gere quatro segredos, rodando este comando quatro vezes:

```bash
openssl rand -hex 32
```

Abra o arquivo (`nano .env`) e preencha:

| Variável | Valor |
|---|---|
| `SITE_HOST` e `API_HOST` | os dois endereços, sem `https://` |
| `PROXIES_CONFIAVEIS` | a faixa anotada na seção 2 |
| `POSTGRES_PASSWORD` | primeiro segredo |
| `DB_API_PASSWORD` | segundo segredo |
| `JWT_ACCESS_SECRET` | terceiro segredo |
| `JWT_REFRESH_SECRET` | quarto segredo |

São quatro valores **diferentes**. A API se recusa a subir com segredo de exemplo, repetido ou fraco, e diz qual variável corrigir.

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
scripts/ops/trocar-senha.sh --provisoria dono@borracharia.local "Primeiro acesso em produção"
docker compose up -d
```

A troca de senha vem **antes** do `up`: enquanto alguém usar a senha de exemplo, a API não sobe. O script gera uma senha provisória e a mostra **uma única vez** no terminal. Anote e passe para o dono: ao entrar, ele cria a senha dele (veja "Primeiro acesso", logo abaixo).

A API tenta subir de novo sozinha até a senha mudar. Se o `up` disser que ela não está pronta, espere um minuto e rode de novo.

Daqui em diante lance tudo na VPS: o que for lançado no PC depois do `pg_dump` não vai junto. Apague os dois arquivos `borracharia-inicial.dump` (PC e VPS) quando tudo estiver conferido; eles têm dados de clientes.

### Opção B: começar vazio

Preencha `SEED_DONO_NOME`, `SEED_DONO_EMAIL` e `SEED_DONO_SENHA` no `.env` e rode:

```bash
docker compose run --rm borracharia-seed
```

Depois apague a senha do `.env`. Ela é provisória: ao entrar, o dono cria a senha dele.

### Primeiro acesso

Quem recebe uma senha provisória entra com ela e cai na tela "Crie sua senha". Até criar, o sistema não mostra nem aceita mais nada. A senha nova precisa de 12 caracteres ou mais; uma frase curta é fácil de lembrar. A tela aparece só essa vez: não há troca de senha pelo sistema depois.

A provisória vale por 72 horas (`SENHA_PROVISORIA_HORAS` no `.env`). Se vencer, a tela de entrada avisa: gere outra com o comando abaixo.

### Trocar a senha de alguém

```bash
scripts/ops/trocar-senha.sh --provisoria EMAIL "Esqueceu a senha"
```

O script gera a senha e a mostra uma vez; a pessoa cria a dela ao entrar. Só funciona num terminal: rodando direto pelo ssh, use `ssh -t`. Para digitar você mesmo uma senha que já fique valendo, tire o `--provisoria`.

Nos dois casos funciona com a API parada. A troca derruba na hora todas as sessões da pessoa e fica na auditoria.

Veja se existe mais algum usuário que veio do PC. Se existir, gere uma provisória para ele também:

```bash
docker compose exec borracharia-db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT email, papel, ativo FROM usuario"'
```

## 6. Abrir para a internet (DNS)

### Antes de ligar: segurança

- [ ] O dono recebeu uma senha provisória, e na lista de usuários (seção 5) não sobra ninguém que você não conheça.
- [ ] `SEED_DONO_SENHA` está vazia no `.env`, e `ls -l .env` mostra `-rw-------`.
- [ ] `docker compose ps` mostra os três containers `healthy` e nenhum com porta publicada (nada como `0.0.0.0:5432`).
- [ ] **A VPS só recebe visita pelo túnel.** Do seu PC, fora da rede da VPS, rode `curl -m 5 http://IP-DA-VPS/`: tem que dar erro de conexão. Se responder, alguém pode falar direto com o Traefik e fingir ser outro IP, burlando o limite de tentativas. Feche as portas 80 e 443 no firewall do provedor, combinando com quem cuida dos outros sistemas da VPS.
- [ ] O backup e o teste de restauração da seção 7 já rodaram uma vez.

Se o domínio também atende outro sistema, **não mude configurações gerais do domínio** na Cloudflare (Always Use HTTPS, HSTS, Rocket Loader, regras para `*`). Elas valem para todos os sistemas do domínio. Se ele já usa "Always Use HTTPS", ótimo; o Rocket Loader, ligado, quebra o nosso site.

### Criar os endereços

1. Descubra o identificador do túnel, na VPS: `cloudflared tunnel list`
2. No painel da Cloudflare, em DNS, crie dois registros:

| Tipo | Nome | Destino | Proxy |
|---|---|---|---|
| CNAME | `borracharia` | `ID-DO-TUNEL.cfargotunnel.com` | ligado |
| CNAME | `api-borracharia` | `ID-DO-TUNEL.cfargotunnel.com` | ligado |

O túnel da VPS entrega qualquer endereço ao Traefik quando tem uma regra geral para isso. Se os testes da seção 4 passaram e o site público der erro 404, é essa regra que precisa ser conferida.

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

**Aviso de falha no celular (opcional, grátis).** Instale o app `ntfy`, assine um tópico com nome impossível de adivinhar (`openssl rand -hex 12` serve) e ponha no `.env`:

```
AVISO_FALHA_URL=https://ntfy.sh/borracharia-NOME_ALEATORIO
```

Você recebe uma mensagem quando o backup ou o teste de domingo falhar. Ela não leva dado nenhum da loja. Para testar: `BACKUP_REMOTO=teste:x scripts/ops/backup-postgres.sh`, que falha de propósito depois de fazer o backup local. O aviso só chega se o script rodar: se a VPS estiver desligada, ninguém avisa. Uma vez por mês, olhe `tail /backup/borracharia/backup.log`.

**Cópia fora da VPS.** Instale o `rclone`, rode `rclone config` e crie um destino numa conta sua, separada da dos outros sistemas. Prefira um destino do tipo *crypt*, que guarda os arquivos criptografados. Depois preencha no `.env`, por exemplo `BACKUP_REMOTO=meudrive:borracharia-backups`, e rode o backup de novo para conferir.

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

Isso volta o programa, não o banco (uma versão anterior à senha provisória ignora essa regra: quem ainda não criou a senha entraria direto): as migrations já aplicadas ficam. Quase sempre a versão antiga convive com elas. Se não conviver, restaure também o backup feito antes do deploy (seção 10).

### Liberar espaço

Guarde as duas ou três últimas versões e apague as outras **pelo nome**:

```bash
docker image rm borracharia-api:VERSAO borracharia-web:VERSAO
```

Atenção: nunca rode `docker system prune` nem `docker compose down -v`. O primeiro mexe também no que é dos outros sistemas; o segundo **apaga o banco**.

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
| `A API não vai subir: ... senha de exemplo` nos logs | gere uma provisória com `scripts/ops/trocar-senha.sh --provisoria` |
| "Sua senha provisória venceu" ao entrar | passaram as 72 horas: gere outra com `scripts/ops/trocar-senha.sh --provisoria` |
| "Muitas tentativas" para uma pessoa só | 10 senhas erradas na conta dela em 15 minutos; espera 15 minutos ou use o aparelho em que ela já entrou |
| Migration termina com `DB_API_PASSWORD: ...` | senha do usuário limitado vazia, curta ou com símbolo: use `openssl rand -hex 32` |
| `exec ... operation not permitted` ao subir **no PC** | Docker instalado por snap: `SEM_NOVOS_PRIVILEGIOS=false` no `.env` do PC, nunca na VPS |
| Site abre, mas não entra e o navegador fala em CORS | `SITE_HOST` diferente do endereço usado |
| Site chama o endereço errado da API | o domínio mudou sem novo `deploy.sh` |
| Entra, mas sai ao recarregar a página | site e API em domínios diferentes, ou acesso sem https |
| Todos bloqueados por muitas tentativas | `PROXIES_CONFIAVEIS` errado (a rede do Traefik pode ter sido recriada: refaça a seção 2) |
| 404 do Traefik | container não está `healthy`, ou domínio diferente do `.env` |
| `Bad Gateway` depois de reiniciar a VPS | container fora da rede do Traefik: `docker compose up -d --force-recreate borracharia-api borracharia-web` |

Nenhum vigia automático acompanha os nossos containers. Eles voltam sozinhos após reiniciar a VPS, mas ninguém avisa se um deles parar.

## 12. Sobre a segurança

- **Trocar segredos.** `DB_API_PASSWORD` e os `JWT_*` podem ser trocados no `.env` seguidos de `docker compose up -d`; trocar os `JWT_*` faz todo mundo entrar de novo. `POSTGRES_PASSWORD` só vale na criação do banco: mudar depois exige trocar também dentro do Postgres.
- **Alguém saiu da loja ou perdeu o celular.** Ainda não há tela para isso. Gerar uma provisória para a pessoa derruba todos os acessos dela na hora.
- **O que o funcionário não vê:** custo, margem, lucro, análises e notas fiscais. Isso é cortado na API, não só na tela.
- **Ensaio no PC com Docker do snap.** Ele não aceita `no-new-privileges` nem consegue parar containers (`permission denied`). O primeiro se resolve com `SEM_NOVOS_PRIVILEGIOS=false`; o segundo, só trocando o Docker do snap pelo oficial.

## 13. Aplicar o plano de características

Muda categorias, características, códigos e nomes de muitos produtos de uma vez, a partir de um arquivo preparado antes ([CARACTERISTICAS.md](CARACTERISTICAS.md), seção 5). Estoque, preço, custo e vendas não mudam: o comando confere isso e desfaz tudo se mudarem.

O plano tem dados da loja: nunca vai para o git. Ponha numa pasta só sua na VPS, porque o plano inverso é gravado nela:

```bash
mkdir -p -m 700 ~/plano-caracteristicas        # na VPS
scp plano-caracteristicas.json USUARIO@VPS:plano-caracteristicas/    # no seu PC
```

### Ensaio numa cópia do banco

```bash
cd /opt/services/borracharia
P=~/plano-caracteristicas/plano-caracteristicas.json
scripts/ops/backup-postgres.sh                                     # mostra o arquivo criado
scripts/ops/restaurar-postgres.sh --novo-banco ensaio_plano /backup/borracharia/ARQUIVO.dump

scripts/ops/aplicar-caracteristicas.sh --banco ensaio_plano $P --leva A             # prévia
scripts/ops/aplicar-caracteristicas.sh --banco ensaio_plano $P --leva A --gravar
scripts/ops/aplicar-caracteristicas.sh --banco ensaio_plano $P --leva B --gravar
```

Confira na saída: a linha `Banco: ensaio_plano`, a lista de mudanças e a tabela "antes / depois" com valores iguais. Ensaie também a volta com o arquivo `plano-caracteristicas-inverso-A-DATA.json` que apareceu na pasta. Depois apague a cópia e os inversos do ensaio, que não servem para o banco de verdade:

```bash
docker compose exec borracharia-db sh -c 'dropdb -U "$POSTGRES_USER" ensaio_plano'
rm ~/plano-caracteristicas/*-inverso-*.json
```

### Aplicar de verdade

Com a loja fechada. O `--gravar` faz um backup antes, sozinho.

```bash
scripts/ops/aplicar-caracteristicas.sh $P --leva A                 # prévia: leia inteira
scripts/ops/aplicar-caracteristicas.sh $P --leva A --gravar
```

A leva B (nomes), alguns dias depois, com os mesmos dois comandos e `--leva B`. Se houver mais de um dono, acrescente `--usuario EMAIL`.

Se aparecer "O cadastro não está como o plano esperava", alguém mudou aqueles produtos depois que o plano foi feito. Nada foi gravado. Corrija o plano ou tire o item, e rode a prévia de novo.

### Voltar atrás

Primeiro a leva B, depois a A, cada uma com o seu plano inverso:

```bash
I=~/plano-caracteristicas/plano-caracteristicas-inverso-B-DATA.json
scripts/ops/aplicar-caracteristicas.sh $I --leva B
scripts/ops/aplicar-caracteristicas.sh $I --leva B --gravar
```

O inverso também para se alguém tiver mudado um daqueles campos depois. Guarde os inversos até ter certeza do resultado.
