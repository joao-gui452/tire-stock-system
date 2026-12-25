# Entrada de estoque por nota fiscal (NF-e): estudo

Estudo de pesquisa, sem código. Objetivo do João: atualizar o estoque **automaticamente** a partir da nota fiscal de compra dos fornecedores.

Legenda: **[F]** fato confirmado em fonte (links no fim) · **[S]** suposição ou conhecimento geral, a conferir · **[?]** precisa conferir antes de decidir (preço, regra).

---

## 1. Resumo executivo e recomendação

**Recomendação: começar pelo XML da NF-e (upload ou compartilhar pelo celular), com tela de revisão. Depois, evoluir para a leitura da chave de acesso de 44 dígitos (câmera) e, só se o volume justificar, para a captura automática por um provedor ou pela SEFAZ.**

Em ordem:

1. **Fase A (começar aqui): importar o XML.** O fornecedor já manda o XML por e-mail/WhatsApp com a mercadoria (é obrigação de quem emite entregar ou disponibilizar a nota **[S]**). O João sobe o arquivo no sistema (ou "compartilha" o arquivo para o PWA). O sistema lê o XML localmente, sem enviar dados a ninguém, casa os itens com os produtos e mostra uma tela de **revisão**. Só grava ao confirmar. Custo: zero. Risco: baixo. Confiabilidade: alta, porque o XML é dado estruturado e assinado, sem OCR.
2. **Fase B: aprender os apelidos.** Tabela `produto_fornecedor_apelido`: o usuário confirma "código X do fornecedor Y = produto Z" uma vez, e nas próximas notas o casamento é automático. Isso é o que realmente torna a entrada "automática" para pneus, onde a descrição é bagunçada.
3. **Fase C: foto/PDF do DANFE por IA (fallback).** Para fornecedor que só manda PDF/foto. A IA só **propõe** (regra do projeto), e o dado vira a mesma tela de revisão. Envia imagem a um serviço externo, então depende de decisão do João (ver seção 7).
4. **Fase D (opcional, só com volume ou dor real): captura automática.** Duas opções: (i) provedor com API de notas recebidas (a partir de R$ 94,90/mês no Focus NFe, **[F]** preço de site, conferir), ou (ii) o sistema falar direto com a SEFAZ (NFeDistribuicaoDFe) com certificado A1. A opção (ii) é possível, mas traz o maior custo de segurança e manutenção, então **não recomendo para uma borracharia pequena** sem uma razão forte.

Por que não começar pela captura automática? Ela exige certificado digital A1 do CNPJ, guardar esse certificado com segurança, respeitar limites da SEFAZ (bloqueio de 1 hora) e manifestar a ciência da operação (que é um ato fiscal em nome da empresa). Tudo isso antes de sabermos se o João tem certificado e quantas notas recebe. O XML por upload resolve 80% do valor sem nada disso **[S]**.

---

## 2. Como funciona hoje a entrada por lista (o que reaproveitar)

Lido no código (fatos do repositório):

- `POST /compras/interpretar` faz a **prévia** (não grava): interpreta texto, casa cada linha com produtos (`RESOLVIDA` / `AMBIGUA` / `NAO_ENCONTRADA`).
- `POST /compras/confirmar` (`confirmarCompra`) faz tudo em **uma transação**: `registrarMovimentos` (movimento `COMPRA`, `origem: "compra"`, motivo obrigatório, trava de produto `FOR UPDATE`), grava `compra` + `compra_item` (imutáveis por trigger) e, se o custo pago difere do cadastro, atualiza `produto.custo` com auditoria. Só o DONO pode mudar custo.
- `movimento_estoque` é livro-razão imutável; saldo vem da view `saldo_estoque`.
- `produto`: nome único (`lower(btrim(nome))`), `codigo` único opcional, `categoria`, `unidade`, `fornecedor_id`, `custo`.
- `fornecedor`: só `nome`, `contato`, `prazo_reposicao_dias`. **Não tem CNPJ.**
- Tipos e schemas Zod ficam em `@borracharia/shared`.

A entrada por NF-e deve ser **mais um jeito de gerar a mesma `compra`**: nova origem `nfe`, mesma transação, mesmos movimentos `COMPRA`, mesma auditoria.

---

## 3. Formatos

### 3.1 XML da NF-e (modelo 55)

- **Chave de acesso: 44 dígitos** **[F]**: cUF(2) + AAMM(4) + CNPJ do emitente(14) + modelo(2) + série(3) + número nNF(9) + tpEmis(1) + código numérico(8) + DV(1). O DV é módulo 11 sobre os 43 primeiros. Modelo `55` = NF-e, `65` = NFC-e. Há notícia do CNPJ alfanumérico mantendo 44 posições **[?]** (conferir o leiaute vigente; o parser não deve assumir só dígitos no CNPJ).
- Estrutura **[F parcial]** : raiz `nfeProc` com `NFe` (`infNFe` + `Signature`) e `protNFe` (protocolo). Dentro de `infNFe`: `ide`, `emit`, `dest`, `det` (1 a 990 itens, cada um com `prod` e `imposto`), `total`, `transp`, `pag`, `infAdic`. `protNFe/infProt/cStat = 100` significa "Autorizado o uso da NF-e".
- Campos de `det/prod` que importam **[S]** (conhecimento do leiaute 4.00, conferir no MOC): `cProd` (código do fornecedor), `cEAN` e `cEANTrib` (GTIN ou `SEM GTIN`), `xProd` (descrição), `NCM`, `CFOP`, `uCom` e `qCom` (unidade e quantidade comercial), `vUnCom` (valor unitário), `vProd` (total do item), `vFrete`, `vSeg`, `vDesc`, `vOutro` (rateios por item), `uTrib`/`qTrib`/`vUnTrib` (unidade tributável). Totais em `total/ICMSTot` (`vNF`, `vFrete`, `vDesc`, `vIPI`, `vST`).
- **Como saber que é nota de ENTRADA (compra) para nós [S]:** o **CNPJ do destinatário (`dest/CNPJ`) é o da borracharia**, `ide/tpNF = 1` (saída do emitente), `ide/finNFe = 1` (normal) e CFOP começando em 5 ou 6 no XML do fornecedor (que vira 1 ou 2 na nossa escrituração: 5102→1102 etc.). Devem ser **rejeitadas ou tratadas à parte**: `finNFe = 4` (devolução), `finNFe = 3` (ajuste), `finNFe = 2` (complementar, não traz itens de estoque), notas de remessa/conserto/bonificação (CFOP diferente de venda), e notas em que o destinatário não é a loja.
- **Nota cancelada:** o XML da nota original não muda. O cancelamento é um **evento** (110111) separado **[S]**; no `nfeProc` do XML recebido pode já constar `cStat` de cancelamento ou não. Consequência: ao importar, checar o status (consulta pela chave quando houver captura online) e, se vier um XML de evento de cancelamento, tratar como estorno (ver 5.6).

### 3.2 DANFE (PDF/QR)

- É só a **representação impressa**; o documento com validade é o XML **[F]** (nfe.io: o XML é a prova legal e deve ser guardado por 5 anos). O DANFE traz a chave de 44 dígitos (código de barras e, na versão atual, QR code) **[S]**.
- Útil para: ler a **chave** (câmera) e, no fallback, extrair itens por IA quando não há XML.

### 3.3 NFC-e (modelo 65)

- Nota de consumidor final, comum quando a borracharia compra no balcão de uma loja (auto peças, atacado no varejo). **[F]** Não há portal nacional unificado de NFC-e: o XML se baixa pela chave no portal de cada UF (via nfe.io). Costuma não trazer o CNPJ do destinatário (consumidor sem identificação), então **não dá para provar que é "nossa"**, e o fluxo é manual: o usuário aponta a câmera, a consulta traz os itens, e a revisão decide. Tratar como **fase tardia**.

---

## 4. Caminhos de obtenção automática: comparativo

| Caminho | Custo | Esforço | Confiabilidade | Segurança/privacidade | Adequação a MEI/ME |
|---|---|---|---|---|---|
| **(a) Upload do XML** (e-mail/WhatsApp do fornecedor) | R$ 0 | Baixo | Alta (dado estruturado, assinado) | Tudo local; só risco de XML malicioso (mitigável) | Excelente. Não exige certificado |
| **(b) Chave de 44 dígitos / QR pela câmera + consulta** | Leitura da chave: R$ 0. Consulta do XML completo: ver nota | Médio | Média: o portal público exige captcha e/ou certificado para o XML completo **[F, fontes divergem]**; sem certificado mostra só dados básicos | Chave não é dado sensível, mas enviar a chave a terceiro revela a compra | Boa só como **atalho para achar/validar a nota**. Para trazer itens, precisa de provedor ou certificado |
| **(c) SEFAZ NFeDistribuicaoDFe direto** com A1 | Certificado A1 do CNPJ **[?]** (preço varia por certificadora, não pesquisado) + hospedagem que já temos | Alto (SOAP com mTLS, NSU, eventos, bloqueios) | Alta quando bem feito; **bloqueio de 1 h** (cStat 656) se errar a regra **[F]** | **Pior**: guardar a chave privada da empresa | Possível, mas desproporcional para loja única |
| **(d) Provedor/API** (Focus NFe, NFe.io, Qive/Arquivei, Sieg, Notaas...) | Focus: Solo R$ 94,90/mês (1 CNPJ, 100 docs, R$ 0,11/doc extra), Start R$ 119,90 **[F, conferir]**. Demais: não achei preço público, **precisa conferir** | Médio (API JSON, webhook) | Alta; o provedor já trata NSU, limites e manifestação | Entrega o certificado A1 (ou procuração) ao terceiro; o provedor passa a ver todas as notas da loja | Aceitável se o volume for alto; mensalidade pesa para loja pequena |
| **(e) Foto/PDF do DANFE por IA (Claude visão)** | Custo por chamada, **[?]** conferir tabela atual | Médio (já existe leitura de foto da lista) | Média: erros de leitura em descrição e números; **sem chave de validação** | Envia imagem da nota (CNPJ, valores) à API da Anthropic: **decisão do João** | Boa como fallback, ruim como caminho principal |

Notas sobre cada caminho:

**(b) Consulta pública.** O portal nacional tem "Consultar NF-e" com chave e captcha, e há botão de download do XML; fontes divergem se exige certificado do destinatário/emitente **[F, divergente]**. Automatizar captcha **não** deve ser feito (fere os termos e é frágil). Existe a ideia de "consulta sem certificado" (Qive Lite) mas **sem validade jurídica** **[F]**.

**(c) Distribuição de DF-e.** Fatos **[F]** (via NFe.io, Senior e outras; o texto oficial é a NT 2014.002, **conferir a versão vigente**):
- Autenticação por certificado ICP-Brasil. Para PJ, pelo CNPJ base (8 dígitos). Um provedor registra que **A1** é o suportado (HSM não).
- Sem documentos novos (cStat 137): esperar **1 hora**. Desrespeitar regras: cStat **656**, CNPJ bloqueado por 1 h; tentar antes de completar 1 h **reinicia** a contagem. Consulta fora da sequência de NSU também bloqueia. Limite de 20 consultas/h por chave ou NSU.
- Usar o mesmo A1 em dois sistemas (ERP + robô) pode causar bloqueio.
- O XML **completo** (procNFe) só vem depois de manifestar ao menos **Ciência da Operação (210210)** **[F, fontes divergem em detalhe]**. Ciência: prazo de 10 dias da autorização; eventos conclusivos (210200 confirmação, 210220 desconhecimento, 210240 não realizada): 180 dias segundo SEFAZ/TOTVS. Uma fonte cita 90 dias **[?]**. A manifestação é ato fiscal em nome da empresa, então **o João (ou contador) deve decidir** quem manifesta e quando.
- O certificado A1 costuma valer 1 ano e precisa renovar **[S]**.

**(d) Provedores.** Focus NFe **[F]**: plano Solo R$ 94,90/mês e Start R$ 119,90 (3 CNPJs), Growth R$ 572,00, "Recebimento de NFe, CTe e NFSe Nacional" listado nos planos Solo a Enterprise, **cada nota emitida ou recebida conta como documento**; 30 dias de teste; é só API (sem tela pronta). A página **não cita MDe** em cada plano **[?]**. Qive: preço "sob consulta", API a partir do plano Gestão **[F, fonte de concorrente]**. Notaas: R$ 0 (20 notas) / R$ 99 / R$ 249, mas o módulo de recebidas está em "acesso antecipado" **[F, fonte do próprio fornecedor, viés promocional]**. Sieg: **sem preço encontrado [?]**; baixa XML com A1 cadastrado no HüB. Meu Danfe: **nada confirmado [?]**. TecnoSpeed: comercial, sem preço público.

**(e) IA.** O projeto já tem leitura de foto de lista de compras (fase 6). Reaproveitar o mesmo mecanismo com um prompt específico para DANFE. Limitar com validação: soma dos itens = total da nota, chave de 44 dígitos com DV válido, CNPJ do destinatário = CNPJ da loja.

---

## 5. Casamento (matching) e regras de negócio

### 5.1 Ordem de casamento por item da nota

1. **Apelido do fornecedor**: `(fornecedor_id, cProd)` já confirmado → produto. Automático.
2. **EAN/GTIN**: `cEAN`/`cEANTrib` diferente de `SEM GTIN` e válido (dígito verificador) → produto com esse `ean` (campo novo, opcional). Pneu e bateria costumam ter GTIN **[S]**; óleo e câmara variam.
3. **Código interno**: `produto.codigo` igual a `cProd` (já existe o campo e o índice único).
4. **Descrição aproximada**: reaproveitar `casar()` de `compras.casamento.ts` sobre `xProd`, com normalização (marca, medida, índice de carga/velocidade, aro). Sugere candidatos, **nunca decide sozinho** abaixo de um limiar.
5. **Sem casamento** → item "novo": o usuário escolhe um produto existente, ou "criar produto" (ver 5.3).

### 5.2 Apelidos por fornecedor (aprendizado)

Quando o usuário confirma o vínculo na tela de revisão, grava `produto_fornecedor_apelido(fornecedor_id, codigo_fornecedor) -> produto_id` (único por par). Na próxima nota, já vem casado. Se a descrição do mesmo `cProd` mudar muito, mostrar aviso ("o código X antes era Y").

### 5.3 Item novo

Botão "Criar produto" abre o formulário já pré-preenchido (nome sugerido a partir de `xProd`, categoria sugerida pelo NCM, custo = `vUnCom` ajustado, unidade, fornecedor). Respeita nome único (erro amigável se já existe) e **categoria obrigatória** escolhida de lista. Criar produto continua sendo a rota existente (`criarProduto`), com auditoria.

### 5.4 Unidades e fator de conversão

`uCom` pode ser `CX`, `PC`, `UN`, `JG`, `KG`, `LT`. Se o fornecedor vende caixa de 12 óleos e o estoque conta unidade, o apelido guarda `fator_conversao` (padrão 1): quantidade de estoque = `qCom` × fator; custo unitário = `vUnCom` ÷ fator. A revisão mostra as duas colunas (quantidade na nota e quantidade no estoque). `fator` obrigatório > 0, inteiro quando o estoque for inteiro.

### 5.5 Custo

- Custo do item = `vUnCom` + rateio de frete/seguro/outras despesas − desconto (`vFrete`, `vSeg`, `vOutro`, `vDesc` por item, quando vierem no item; se vierem só nos totais, ratear proporcional ao `vProd`). IPI e ICMS-ST entram no custo quando o imposto **não é recuperável** (loja no Simples/MEI não recupera crédito de ICMS) **[S]**: **perguntar ao contador do João** qual o regime.
- Política hoje: o código atualiza `produto.custo` para o custo pago (**último custo**), só pelo DONO, com auditoria. Manter igual no começo. **Custo médio** é melhoria futura que exigiria camada nova (não existe hoje). Recomendação: manter o último custo e guardar `custo_anterior` em cada item (já existe em `compra_item`).

### 5.6 Duplicidade, cancelamento e devolução

- **Idempotência:** `nota_fiscal.chave_acesso` com `UNIQUE`. Reimportar a mesma chave não duplica: mostra "esta nota já foi lançada em DD/MM/AAAA, compra nº N". Também guardar o hash SHA-256 do XML bruto.
- **Estado da nota** `IMPORTADA` (revisão pendente) → `CONFIRMADA` (gerou compra) → `CANCELADA`/`ESTORNADA`. A tabela de nota é imutável **depois de confirmada**, como `compra`.
- **Cancelamento depois de lançada:** gera um movimento de **AJUSTE negativo** com motivo `Cancelamento NF-e nº X, chave ...` (correção = novo ajuste; o livro-razão não se edita). Se o saldo atual não cobre (já vendeu), a regra "saldo nunca negativo" bloqueia: o usuário resolve manualmente. **Nunca apagar.**
- **Devolução ao fornecedor** (`finNFe = 4` emitida **por nós**, ou nota de devolução recebida): fora do escopo inicial; rejeitar com mensagem clara. Planejar como fase posterior (movimento de saída `AJUSTE` com motivo).

### 5.7 Pneus

Descrição bagunçada (ex.: `PNEU 175/70R13 82T XL GOODYEAR DIRECTION TOURING`). Plano: extrair medida por regex (`\d{3}/\d{2}\s?R\s?\d{2}`), aro, marca e índice da descrição e usar como **sinais de casamento** (a medida obrigatoriamente igual, senão não sugere). Isso evita casar 175/70R13 com 175/70R14. O sistema já tem colunas por tipo de produto na área de análises; reaproveitar a ideia de campos por categoria **[S]**.

---

## 6. Segurança, privacidade e legal

- **Certificado A1:** **nunca** em git nem em `.env` em texto puro. Só se a Fase D (c) for adotada: arquivo `.pfx` fora do repositório e fora do contêiner de imagem, senha em segredo do orquestrador (Docker secret) ou cifrado em repouso (AES-GCM, chave mestra em variável validada em `env.ts`), permissão `0600`, nunca logar, rotação anual. Só o DONO pode cadastrar. **Alternativa mais segura:** usar provedor e não guardar o certificado (mas então o provedor o guarda).
- **LGPD:** XML traz CNPJ/CPF e valores. Dados de pessoa física podem aparecer em `dest`/`transp`. Guardar só o necessário, não logar o XML inteiro (logs com `pino` só da chave e do número), e **não enviar a terceiros (provedor ou IA) sem decisão do João** (ele é o controlador).
- **XML malicioso:** parser com **entidades externas e DTD desabilitados** (XXE e "billion laughs"), limite de tamanho (ex.: 2 MB, configurável em `.env` validado em `env.ts`), limite de itens (990, o máximo do leiaute), aceitar só `application/xml`/`text/xml`, validar contra a estrutura esperada (Zod depois do parse), nunca interpolar valores do XML em SQL (usar parâmetros). Conferir o campo `Signature` e o protocolo `protNFe` (cStat 100) como **checagem de integridade**; validação criptográfica completa da assinatura é desejável, mas uma biblioteca nova deve ser **justificada** (regra do projeto). Se não validar a assinatura, a tela de revisão precisa deixar claro e o motivo da compra registra "XML não verificado" **[S]**.
- **Guarda do XML:** manter o XML original por **5 anos** **[F, nfe.io]** (obrigação do contribuinte), no banco (`bytea`/`text`) ou arquivo; é pouco volume.
- **Manifestação do destinatário:** só na fase de captura online, e como ato **do dono**, nunca automático sem ele saber.
- **Limites:** upload com limite por requisição e por usuário; rejeitar XML cujo `dest/CNPJ` não seja o da loja (config `LOJA_CNPJ` no `.env`, validado).

---

## 7. Encaixe nas regras do projeto

| Regra | Como a NF-e cumpre |
|---|---|
| Todo ato que altera dado exige motivo (mín. 3) | Motivo montado pelo sistema: `Compra NF-e nº 1234, fornecedor Fulano, chave 3524...` (editável, mas nunca vazio) |
| Livro-razão imutável | Gera movimentos `COMPRA` com `origem = 'nfe'`; estorno = `AJUSTE` |
| Saldo nunca negativo | Entradas só somam; cancelamento obedece à trava |
| Nome único | Criação de produto pela revisão passa pela mesma rota e regra |
| Produto sempre escolhido de lista | Vínculo item da nota ↔ produto é um seletor, nunca texto livre |
| IA nunca grava direto | A IA (fallback DANFE) só preenche a **prévia**; quem confirma é o usuário |
| Auditoria | `registrarAuditoria` em: importação, vínculo de apelido, criação de produto, alteração de custo, confirmação, estorno |
| Fornecedor com prazo de reposição | Fornecedor identificado pelo CNPJ do emitente; se não existe, oferece cadastrar (nome = razão social/fantasia, **CNPJ novo campo**) |
| Datas no padrão dd/mm/aaaa | Exibir `dhEmi` assim na revisão e na lista |
| Filtros estilo planilha | A tela de revisão usa a tabela genérica com filtro por coluna já existente nas análises |

---

## 8. Modelo de dados proposto

Migração `007_nota_fiscal.sql` (nome sugerido; seguir o padrão `-- Up/Down Migration`):

```sql
-- CNPJ do fornecedor, para casar com emit/CNPJ da nota.
ALTER TABLE fornecedor ADD COLUMN cnpj text CHECK (cnpj IS NULL OR length(cnpj) = 14);
CREATE UNIQUE INDEX uq_fornecedor_cnpj ON fornecedor (cnpj) WHERE cnpj IS NOT NULL;

-- GTIN opcional do produto.
ALTER TABLE produto ADD COLUMN ean text CHECK (ean IS NULL OR ean ~ '^[0-9]{8,14}$');
CREATE UNIQUE INDEX uq_produto_ean ON produto (ean) WHERE ean IS NOT NULL;

CREATE TABLE nota_fiscal (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chave_acesso    text NOT NULL UNIQUE CHECK (length(chave_acesso) = 44),
  modelo          text NOT NULL CHECK (modelo IN ('55','65')),
  numero          integer NOT NULL,
  serie           integer NOT NULL,
  emitida_em      timestamptz NOT NULL,
  emitente_cnpj   text NOT NULL,
  emitente_nome   text NOT NULL,
  fornecedor_id   uuid REFERENCES fornecedor(id),
  valor_total     numeric(14,2) NOT NULL,
  valor_frete     numeric(14,2) NOT NULL DEFAULT 0,
  valor_desconto  numeric(14,2) NOT NULL DEFAULT 0,
  status          text NOT NULL CHECK (status IN ('PENDENTE','CONFIRMADA','DESCARTADA','ESTORNADA')),
  origem          text NOT NULL CHECK (origem IN ('xml','chave','sefaz','provedor','ia')),
  xml_sha256      text,
  xml_bruto       text,                  -- guarda legal de 5 anos
  compra_id       uuid REFERENCES compra(id),  -- preenchido ao confirmar
  usuario_id      uuid REFERENCES usuario(id),
  criado_em       timestamptz NOT NULL DEFAULT now(),
  confirmada_em   timestamptz
);

CREATE TABLE nota_fiscal_item (
  id                bigserial PRIMARY KEY,
  nota_fiscal_id    uuid NOT NULL REFERENCES nota_fiscal(id),
  n_item            integer NOT NULL,
  codigo_fornecedor text NOT NULL,        -- cProd
  ean               text,
  descricao         text NOT NULL,        -- xProd
  ncm               text,
  cfop              text,
  unidade           text NOT NULL,        -- uCom
  quantidade        numeric(14,4) NOT NULL,
  valor_unitario    numeric(14,4) NOT NULL,
  valor_total       numeric(14,2) NOT NULL,
  produto_id        uuid REFERENCES produto(id),   -- vínculo escolhido na revisão
  fator_conversao   numeric(10,4) NOT NULL DEFAULT 1 CHECK (fator_conversao > 0),
  custo_final       numeric(12,2),                 -- após rateios, por unidade de estoque
  UNIQUE (nota_fiscal_id, n_item)
);

CREATE TABLE produto_fornecedor_apelido (
  id                 bigserial PRIMARY KEY,
  fornecedor_id      uuid NOT NULL REFERENCES fornecedor(id),
  codigo_fornecedor  text NOT NULL,
  produto_id         uuid NOT NULL REFERENCES produto(id),
  fator_conversao    numeric(10,4) NOT NULL DEFAULT 1 CHECK (fator_conversao > 0),
  criado_por         uuid REFERENCES usuario(id),
  criado_em          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fornecedor_id, codigo_fornecedor)
);
```

Observações:
- `compra` ganha `nota_fiscal_id` opcional (ou só a via inversa acima; escolher uma). Em `compra_item` nada muda.
- `nota_fiscal` fica imutável **após CONFIRMADA** (trigger só deixa mudar `status` para `ESTORNADA`), seguindo `compra`. Enquanto `PENDENTE`, o vínculo item↔produto é editável.
- Se a Fase D (c) vier: `dfe_cursor(cnpj, ult_nsu, proxima_consulta_em)` e `certificado` (blob cifrado) em migração própria.

---

## 9. Contratos de API e telas

Rotas (todas com `exigirUsuario`; schemas Zod em `packages/shared/src/nota-fiscal.ts`):

| Rota | Papel | Faz |
|---|---|---|
| `POST /notas-fiscais/importar-xml` (multipart, 1 ou N arquivos) | qualquer usuário | Valida, parseia, rejeita duplicada (409 com link para a compra), cria `nota_fiscal PENDENTE` + itens já com casamento sugerido. **Não mexe em estoque.** Retorna a **prévia** |
| `GET /notas-fiscais?status=` | usuário | Lista (mais recentes primeiro, datas dd/mm/aaaa) |
| `GET /notas-fiscais/:id` | usuário | Nota, itens, casamento, avisos (CFOP estranho, destinatário diferente, `finNFe` ≠ 1) |
| `PATCH /notas-fiscais/:id/itens/:n` | usuário | Define `produtoId`, `fatorConversao`, ou "ignorar item" (com motivo) |
| `POST /notas-fiscais/:id/itens/:n/criar-produto` | usuário (custo só DONO) | Cria produto pré-preenchido pela rota existente |
| `POST /notas-fiscais/:id/confirmar` | usuário (custo diferente: DONO) | Em **uma transação**: `registrarMovimentos` (origem `nfe`), `compra` + `compra_item`, grava apelidos, atualiza custo com auditoria, marca `CONFIRMADA`. Body: `{ motivo? }` (padrão montado) |
| `POST /notas-fiscais/:id/descartar` | usuário | `DESCARTADA` com motivo |
| `POST /notas-fiscais/:id/estornar` | DONO | Ajuste negativo com motivo; só se saldo cobre |
| `POST /notas-fiscais/interpretar-chave` | usuário | Valida DV da chave, extrai UF/CNPJ/número; se já existe, avisa. Sem consulta externa na Fase B |

Telas (mobile-first):
1. **Estoque > Entrada > "Por nota fiscal"**: escolher/arrastar XML (e "compartilhar para o app" via Web Share Target do PWA **[S]**).
2. **Revisão**: cabeçalho (fornecedor, nº, data dd/mm/aaaa, total, avisos) e **tabela estilo planilha com filtro no cabeçalho** (item da nota ↔ produto, quantidade na nota × no estoque, custo, status "casado / sugerido / novo"). Filtros: "só pendentes", "só novos". Botão **Confirmar** desligado enquanto houver item sem destino.
3. **Notas lançadas**: lista com status e link para a compra.

---

## 10. Fluxo passo a passo (Fase A + B)

1. Fornecedor envia o XML; João abre o app, "Entrada por nota", seleciona o arquivo.
2. Servidor valida tamanho/tipo, parseia com DTD desligado, confere `protNFe cStat = 100`, `mod = 55`, `dest/CNPJ = LOJA_CNPJ`, `finNFe = 1`.
3. Chave já existe? Mostra "já lançada" e para (idempotência).
4. Fornecedor pelo `emit/CNPJ`; se não existe, oferece cadastrar com um clique (nome pré-preenchido).
5. Para cada item: apelido, EAN, código, descrição aproximada (5.1). Prévia na tabela.
6. Usuário revisa; itens novos viram produto ou vínculo; ajusta fator de caixa × unidade.
7. **Confirma**. Transação única: movimentos `COMPRA` (`origem = 'nfe'`), `compra`, custo, apelidos, auditoria, nota `CONFIRMADA`.
8. Saldo atualizado na hora (view); a nota fica guardada (XML original) e visível na lista.
9. Qualquer erro reverte tudo (nenhum estoque parcial).

---

## 11. Plano em fases (cada uma um PR) e estimativa

Estimativas **[S]** em dias úteis de trabalho de uma pessoa/agente, sem contar revisão.

| Fase | Entrega | Esforço |
|---|---|---|
| **A1** | Migração (fornecedor.cnpj, produto.ean, nota_fiscal, nota_fiscal_item, apelido), schemas shared, parser de XML seguro com testes (XXE, tamanho, DV da chave, `finNFe`/CFOP) | 2 a 3 |
| **A2** | Importar XML + prévia + casamento (apelido, EAN, código, fuzzy) + criação de fornecedor pelo CNPJ | 2 a 3 |
| **A3** | Confirmar/descartar em transação (movimentos, compra, custo, auditoria), idempotência, testes de integração | 2 |
| **A4** | Frontend: upload, tela de revisão com tabela filtrável, lista de notas, datas dd/mm/aaaa | 3 a 4 |
| **B** | Apelidos aprendidos, fator de conversão, regex de medida para pneus, avisos de mudança de descrição | 2 |
| **C** | Foto/PDF do DANFE por IA como proposta (reaproveita a leitura de foto existente), validações cruzadas | 2 a 3 |
| **E** | Estorno/cancelamento, devolução (opcional) | 2 |
| **D** | Captura automática: provedor **ou** SEFAZ + cofre do certificado + manifestação | 5 a 10 (**só após decisão**) |

Total do núcleo útil (A1 a B): **cerca de 11 a 15 dias**.

---

## 12. Riscos

- **Fornecedor que não manda XML** (só foto/PDF, ou nota de balcão NFC-e): cai no fallback de IA/manual. Risco de erro de leitura mitigado por revisão obrigatória.
- **Mapeamento errado de apelido** gera estoque no produto errado. Mitigação: confirmação visual, aviso quando a descrição muda, e o estorno via AJUSTE com motivo.
- **Unidade caixa × unidade** mal configurada multiplica estoque. Mitigação: coluna "quantidade no estoque" sempre visível; alerta quando a quantidade final passa de X vezes a média histórica **[S]**.
- **Assinatura não validada** aceitaria XML forjado. Mitigação: checar protocolo, e (se possível) consulta online da chave; decidir se vale adicionar biblioteca de assinatura.
- **Regras da SEFAZ mudam** (NT 2014.002 tem várias versões, CNPJ alfanumérico). Mais um motivo para preferir provedor se a Fase D vier.
- **Certificado A1** vazado = risco fiscal grave (emissão em nome da empresa). Só adotar com cofre adequado.
- **Impostos no custo:** regime tributário errado distorce margem.
- **Dado do fornecedor** em tela e logs: cuidado com LGPD.

---

## 13. Perguntas em aberto para o João

1. A borracharia **tem certificado digital A1** do CNPJ? Já paga contador que o usa? (define se a Fase D é viável)
2. A loja **recebe NF-e (modelo 55) dos fornecedores** ou muita coisa vem como nota de balcão (NFC-e) / sem nota?
3. **De quais fornecedores compra** e como cada um envia a nota (XML por e-mail, WhatsApp, só PDF, impresso na entrega)?
4. **Quantas notas por mês** (e quantos itens por nota)? Define se vale pagar provedor.
5. **Regime tributário** (MEI, Simples, outro) e se o contador quer o custo com ou sem impostos (IPI, ST, frete).
6. **CNPJ da loja** (para validar o destinatário) e se há mais de um CNPJ.
7. Pode **enviar imagem de nota à API da Anthropic** (Fase C) e a um **provedor externo** (Fase D)? Hoje o plano é só processar localmente.
8. Quer **custo = último custo** (como hoje) ou **custo médio** no futuro?
9. Prefere que o sistema **manifeste ciência da operação** automaticamente (Fase D) ou que o contador faça?
10. Quem pode confirmar uma nota: qualquer funcionário (exceto mudar custo, como hoje) ou só o dono?

---

## 14. Fontes consultadas

Fatos de captura e SEFAZ (a maioria são **fontes de terceiros**; o texto oficial é a NT 2014.002 e o MOC no Portal Nacional da NF-e, **conferir versão vigente**):

- NFe.io, processamento e periodicidade da distribuição: https://nfe.io/docs/distribuicao-processamento-e-periodicidade/
- NFe.io, como baixar XML na SEFAZ: https://nfe.io/docs/duvidas-frequentes/como-fazer-download-do-xml-na-sefaz/
- NFe.io, consulta SEFAZ: https://nfe.io/docs/documentacao/consultas/notas-fiscais/consulta-sefaz/
- NT 2014.002 v1.40 (WsNFeDistribuicaoDFe): https://www.reformatributaria.com/wp-content/uploads/2026/07/NT2014.002_v1.40-WsNFeDistribuicaoDFe-CNPJ-alfa.pdf
- NT 2014.002 v1.13 a 1.15: https://inventti.com.br/wp-content/uploads/2022/05/NT2014.002_v1.13-a-1.15-WsNFeDistribuicaoDFe-1.pdf
- Senior, regras de uso indevido: https://documentacao.senior.com.br/exigenciaslegais/noticias/federal/2022/2022-03-10-nt-2014-002-atualizacao-das-regras-de-uso-indevido-do-web-service-nfedistribuicaodfe
- Inventti, regras de uso indevido: https://inventti.com.br/nf-e-atualizacao-das-regras-de-uso-indevido-do-web-service-nfedistribuicaodfe/
- Notaas, rejeição 656: https://www.notaas.com.br/blog/post/rejeicao-656-consumo-indevido-distribuicao-dfe-sefaz-nsu-backoff-api/
- Focus NFe, como consultar NF-e recebidas: https://focusnfe.com.br/blog/como-consultar-suas-nfes-recebidas-e-cuidados-necessarios/
- Focus NFe, preços: https://focusnfe.com.br/precos/ (**valores lidos em 24/12/2026, conferir**)
- Focus NFe, Manifestação do Destinatário: https://focusnfe.com.br/produtos/manifestacao-destinatario-mde/
- Comparativo Qive/Focus/TecnoSpeed/Notaas (do próprio Notaas, viés promocional): https://www.notaas.com.br/blog/post/qive-arquivei-vs-focus-nfe-vs-tecnospeed-vs-notaas-api-notas-recebidas/
- Manifestação do destinatário (prazos divergentes entre fontes): https://goias.gov.br/economia/manifestacao-do-destinatario/ · https://www.sefaz.pe.gov.br/Servicos/nota-fiscal-eletronica/Paginas/manifestacaoo-do-destinatario.aspx · https://portal.sefaz.pb.gov.br/ser/images/e-docs/FAQ_MANIFESTACAO_DESTINATARIO.pdf · https://legislacao.fazenda.sp.gov.br/Paginas/RC22898_2020.aspx · https://conteudo.fiscal.io/blog/prazos-para-manifestacao-do-destinatario-em-nfe · https://blog.tecnospeed.com.br/manifestacao-do-destinatario/
- Chave de acesso: https://focusnfe.com.br/blog/como-e-formada-a-chave-de-acesso-de-nf-e-nfc-e-ct-e-e-mdf-e/ · https://blog.tecnospeed.com.br/chave-de-acesso/ · https://suporte.senior.com.br/hc/pt-br/articles/53127658474772-GKO-FRETE-Nota-fiscal-Estrutura-da-chave-de-acesso
- Estrutura do XML: https://buscadorncm.com.br/nfe/tags-xml · https://sebrae.com.br/Sebrae/Portal Sebrae/UFs/SP/nfe/Manual_layout_txt_emissor_nfe400.pdf
- Download por chave e certificado (fontes divergem): https://conteudo.fiscal.io/baixar-xml-pela-chave-de-acesso/ · https://oobj.com.br/bc/article/como-fazer-o-download-do-xml-nf-e-ou-ct-e-no-portal-nacional-da-sefaz-6.html
- Qive, consulta sem certificado (sem validade jurídica): https://qive.com.br/blog/consulta-nfe-sem-certificado-digital-arquivei-lite
- Sieg, FAQ de download automático: https://www.reclameaqui.com.br/empresa/sieg-solucoes-inteligentes/faq/
- Portal Nacional da NF-e (consulta e documentação oficial, não aberto diretamente nesta pesquisa): https://www.nfe.fazenda.gov.br/

**Não confirmado em fonte, precisa conferir:** preço do certificado A1; preços de Qive, Sieg, NFe.io (recebidas), Meu Danfe; se o plano Solo da Focus inclui MDe; prazo vigente do evento conclusivo (180 vs 90 dias); regras exatas de CFOP de entrada por regime; custo por chamada da IA de visão.

---

## 15. O que foi implementado (fases A1 a A4 e B)

- Telas: `/estoque/notas-fiscais` (envio de XML e lista) e `/estoque/notas-fiscais/[id]` (revisão). Só o DONO, também na API.
- Código: `backend/src/nota-fiscal/` (puro: leitura, contas, casamento, revisão), `backend/src/services/notas-fiscais.service.ts`, contrato em `packages/shared/src/nota-fiscal.ts`, migration `008_nota_fiscal.sql`.
- O XML é conferido na estrutura, na chave de acesso e no protocolo que vem no arquivo (situação 100, ou 150: autorizada fora do prazo de envio, conforme as NT 2025.001 e 2026.002; as demais são recusadas). **Não** há consulta à SEFAZ nem validação da assinatura digital.
- Revisar é rascunho: não mexe em estoque nem cadastro. Confirmar cria fornecedor e produtos novos, a compra, os movimentos (`origem = 'nfe'`), o custo, os apelidos e a auditoria em uma transação, com o mesmo motivo.
- Nota lançada ou descartada é imutável (trigger). A descartada pode ser enviada de novo: vira outra nota, e a antiga fica no histórico.
- Frete, desconto e impostos que vêm em cada item são respeitados; só a diferença para o total da nota é rateada pelo valor. Item ignorado fica com a parte dele, que não entra no custo dos outros.
- Apelido guarda também a unidade: se o fornecedor troca UN por CX no mesmo código, o fator é pedido de novo. O código de barras da unidade é aprendido ao confirmar.
- Variáveis: `LOJA_CNPJ` (opcional), `NFE_XML_MAX_KB`, `NFE_VARIACAO_CUSTO_MAX_PCT`.
