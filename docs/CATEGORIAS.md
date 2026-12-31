# Categorias dinâmicas e atributos de produto

Entrada para quem vai fazer a tela de Produtos (uma tabela por categoria, colunas próprias, botão de adicionar categoria).
Proposta de novas características: [CARACTERISTICAS.md](CARACTERISTICAS.md).
Contrato em `packages/shared/src/categorias.ts` (+ `produtoInputSchema`/`produtoSchema` em `schemas.ts`).

## Modelo de dados (migration `007_categorias_dinamicas.sql`)

- `categoria`: `id`, `nome` (único sem diferenciar caixa/espaços), `grupo` (nullable), `ordem`, `ativa`, `criada_em`.
  - `grupo` junta categorias na mesma aba: "Pneu" e "Pneu remold" têm `grupo = "Pneus"`. Categoria sem grupo é a própria aba.
- `categoria_atributo`: `id`, `categoria_id`, `chave` (estável, `^[a-z][a-z0-9_]{0,39}$`), `rotulo`, `tipo` (`texto`|`numero`|`lista`), `opcoes` (jsonb, só `lista`), `sufixo`, `obrigatorio`, `ordem`, `ativo`.
- `produto.categoria_id` (NOT NULL) e `produto.atributos jsonb` (`{ chave: valor }`, só chaves com valor).
- `produto.categoria` (texto) continua existindo, **derivado** de `categoria_id` por trigger (compatibilidade: insert antigo só com o nome ainda funciona; renomear a categoria atualiza o texto).
- Seed: Pneu, Pneu remold (aro, largura, perfil), Câmara de ar (aro, aplicacao=lista Carro/Moto), Bateria (amperagem, marca), Óleo (viscosidade), Roda (aro), Outros (nenhum).
- Backfill: os produtos existentes ganharam `categoria_id` e `atributos` extraídos do nome (regras em `backend/src/categorias/extrair-atributos.ts`). O que não dá para extrair fica ausente.
- Migration reversível (`-- Down`); o Down remove as colunas novas e as tabelas (os valores de `atributos` se perdem, `produto.categoria` texto permanece).

### Opcional e "não se aplica" (migration `010_caracteristicas_opcionais.sql`)

- `categoria_atributo.cobrar` (padrão `true`): `false` = opcional. Aparece no cadastro e na tabela, mas não conta em Cadastros incompletos. Não combina com `obrigatorio` (422).
- `produto.atributos_na text[]` (padrão `{}`): chaves dispensadas naquele produto (ex.: `perfil` num 185 R14). Na API, `atributosNa`.
- A mesma chave nunca tem valor e marca. Preencher o valor tira a marca; trocar de categoria tira as marcas que a nova não tem. A marca também atende um atributo `obrigatorio`.
- A versão anterior do sistema convive com as colunas, mas não limpa a marca. Por isso a leitura ignora marca de chave com valor ou de outra categoria.

## Decisões

- Atributo é identificado pela `chave` (nunca muda); `rotulo`, `opcoes`, `sufixo`, `ordem`, `obrigatorio` e `ativo` podem mudar. O **tipo não muda** depois de criado.
- Ocultar atributo = `ativo: false` (reversível, valores gravados são mantidos; não aceita valor novo). Não existe apagar atributo.
- Categoria com produtos (ativos ou não) **não pode ser apagada** (422); use `ativa: false` para ocultá-la (não aceita produto novo).
- Remover opção de uma lista que algum produto usa é bloqueado (422).
- `obrigatorio` só é exigido quando o pedido grava atributos ou troca a categoria do produto; editar o preço de um produto antigo sem o atributo não trava.
- Em `PATCH /produtos/:id`, `atributos` **substitui o conjunto inteiro** (mande o objeto completo; `null` ou `""` remove a chave). Trocar `categoria` revalida os atributos contra a nova categoria.
- Valor numérico é JSON number (`60`, não `"60"`); lista é uma das `opcoes`; texto até 80 caracteres.
- `medida` (string "175/70 R13", ou "185 R14" sem perfil) é derivada de `largura`/`perfil`/`aro` e só vem preenchida quando existem; use para ordenar/mostrar pneus.
- Toda alteração de categoria exige `motivo` (≥3) e grava auditoria (`entidade = "categoria"`) na mesma transação.
- Categorias novas não têm regra de extração do nome: os atributos são preenchidos pelo usuário. A importação da planilha usa as categorias padrão pelo nome (se o dono renomear "Pneu", a importação falha com "categoria não existe"). Filtro e Fluidos e sprays também são reconhecidos; se não existirem, o produto vai para Outros.
- A extração do nome nunca adivinha: sem indicação, ou com duas medidas, dois usos ou duas marcas, o atributo fica vazio. A medida de pneu é lida por `medidasNoTexto` (`packages/shared/src/medidas.ts`), a mesma regra da busca; medida em polegadas fica vazia. `atributosDoNome` só devolve o que a categoria tem, visível e do mesmo tipo.
- Nome sugerido: `sugerirNome` em `packages/shared/src/nome-produto.ts`. Lê estas chaves: `aro`, `largura`, `perfil`, `marca`, `modelo_ou_linha` (ou `modelo`, `linha`), `aplicacao`, `serve_ate_o_aro`, `modelo_ou_medida`, `bico`, `amperagem`, `polo_positivo`, `uso`, `viscosidade`, `tipo`, `volume`, `formato`, `serve_em`, `especificacao`, `material`, `furacao`. São as que a tela gera a partir dos rótulos de [CARACTERISTICAS.md](CARACTERISTICAS.md). No filtro, o nome termina com o código do produto. Óleo de uso "Direção hidráulica" vira "Óleo hidráulico", como o balcão procura. Categoria sem modelo: nome dela e as características na ordem.

## API (`/api/v1`)

Erros: `{ "erro": { "codigo", "mensagem", "detalhes?" } }`. Validação de schema = 400 (`VALIDACAO`); regra de negócio = 422 (`REGRA_NEGOCIO`); duplicidade = 409 (`CONFLITO`); funcionário em rota de dono = 403.

### `GET /categorias` (funcionário ou dono)
Todas as categorias (inclusive ocultas), ordenadas por `ordem`, com atributos (inclusive inativos) por `ordem`.
```json
[{
  "id": "…uuid", "nome": "Bateria", "grupo": null, "ordem": 4, "ativa": true, "totalProdutos": 12,
  "atributos": [
    { "id": "…", "chave": "amperagem", "rotulo": "Amperagem", "tipo": "numero", "opcoes": null, "sufixo": " A", "obrigatorio": false, "cobrar": true, "ordem": 1, "ativo": true },
    { "id": "…", "chave": "marca", "rotulo": "Marca", "tipo": "texto", "opcoes": null, "sufixo": null, "obrigatorio": false, "cobrar": true, "ordem": 2, "ativo": true }
  ]
}]
```
Colunas de uma tabela = colunas fixas do produto + `atributos.filter(a => a.ativo)`.

### `POST /categorias` (dono) → 201 `Categoria`
```json
{ "nome": "Filtro", "grupo": null, "motivo": "Novo tipo de produto",
  "atributos": [
    { "chave": "aplicacao", "rotulo": "Aplicação", "tipo": "lista", "opcoes": ["Óleo", "Ar"], "obrigatorio": true },
    { "chave": "rosca", "rotulo": "Rosca", "tipo": "numero", "sufixo": " mm" }
  ] }
```
`opcoes` obrigatório para `lista` e proibido nos outros tipos. Nome repetido (sem diferenciar caixa) = 409.

### `PATCH /categorias/:id` (dono) → 200 `Categoria`
Qualquer subconjunto (ao menos um campo além de `motivo`):
```json
{ "nome": "Filtros", "grupo": "Filtros e peças", "ordem": 3, "ativa": true,
  "novosAtributos": [{ "chave": "cor", "rotulo": "Cor", "tipo": "texto" }],
  "atributos": [{ "chave": "rosca", "ativo": false }, { "chave": "aplicacao", "rotulo": "Uso", "opcoes": ["Óleo", "Ar", "Combustível"] }],
  "motivo": "Ajuste de cadastro" }
```
`atributos` edita existentes por `chave` (rotulo, opcoes, sufixo, obrigatorio, cobrar, ordem, ativo); chave/tipo não mudam. `novosAtributos` com chave existente = 409. `grupo: null` limpa o grupo.

### `DELETE /categorias/:id` (dono) → 204
Body `{ "motivo": "…" }`. 422 se a categoria tiver produtos.

### Produtos (mudanças)
- `POST /produtos` (dono): `categoria` (nome, qualquer caixa) + `atributos`.
```json
{ "nome": "Bateria Moura 60A", "categoria": "Bateria", "atributos": { "amperagem": 60, "marca": "Moura" }, "custo": 300, "precoTabela": 450 }
```
- `PATCH /produtos/:id` (dono, `motivo` obrigatório): aceita `categoria`, `atributos` e `atributosNa` (cada um substitui o conjunto). Sem `atributosNa`, ficam as marcas que ainda servem.
- `PATCH /produtos/lote` (dono): vários produtos com um motivo, tudo ou nada, auditoria por produto. Até 200 produtos.
```json
{ "motivo": "Completar cadastro", "itens": [
  { "id": "…", "custo": { "de": null, "para": 199.9 }, "atributos": { "perfil": { "de": null, "para": 70 } } } ] }
```
  - Campos: `custo`, `precoTabela`, `estoqueMinimo` e `atributos`. Nome e estoque não entram aqui.
  - Ao contrário do `PATCH /produtos/:id`, `atributos` **mescla**: só as chaves enviadas mudam (`para: null` limpa). "Não se aplica" ocupa o lugar do valor: `{ "de": null, "para": { "naoSeAplica": true } }`.
  - `obrigatorio` só impede limpar a própria chave: dá para completar um atributo por vez.
  - `de` é o valor que a pessoa viu. Se o gravado já é outro: 409 com `detalhes.conflitos: [{ id, nome, campo, atual }]`.
  - Valor inválido: 422 com `detalhes.invalidos: [{ id, campo, mensagem }]`. `campo` de atributo é `attr:<chave>`.
- `GET /produtos` (`?categoria=<nome>&q=&abaixoMinimo=&incluirInativos=`) e `GET /produtos/:id` devolvem, além do que já existia:
```json
{ "id": "…", "nome": "Pneu 1757013", "categoria": "Pneu", "categoriaId": "…uuid",
  "atributos": { "largura": 175, "perfil": 70, "aro": 13 }, "atributosNa": [], "medida": "175/70 R13", "saldo": 4, "…": "…" }
```
- Erros típicos (422): `Aro deve ser um número`, `Aplicação: "Gás" não é uma opção válida (Óleo, Ar)`, `O atributo "cor" não existe na categoria "Pneu"`, `Amperagem é obrigatório para a categoria "Bateria"`, `A categoria "X" não existe. Cadastre a categoria antes de usá-la.`

### Outros contratos que mudaram
- `categoria` em `/analises/*` (margem, giro, sugestões) é `string` (nome); o enum `CATEGORIAS` foi removido. Constante de fallback: `CATEGORIAS_PADRAO`; tipo `CategoriaPadrao`.
- Assistente: nova ferramenta `listar_categorias`; `buscar_produtos` devolve `atributos`.

## Para a tela
- Helper de validação no cliente: `validarAtributosProduto(definicoes, atributos, { categoria, exigirObrigatorios })` (`@borracharia/shared`), a mesma regra do servidor.
- Análises: cada produto vem com `categoria`, `categoriaId`, `atributos` e `medida`, como em `GET /produtos`. Abas e colunas saem de `montarAbas` e `colunasDaAba`, as mesmas de Produtos; nada é lido do nome.
- Testes: `backend/src/categorias/*.test.ts` (extrator, validação) e `backend/src/services/categoria.integracao.test.ts` (rodam com `TEST_DATABASE_URL` apontando para banco com "teste" no nome; com ele ativo os arquivos de teste rodam em série).
