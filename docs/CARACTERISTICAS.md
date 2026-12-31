# Características dos produtos: proposta e plano

Estudo para tirar do nome o que deveria ser coluna. O que já foi feito está em [CATEGORIAS.md](CATEGORIAS.md) e na seção 5. Os exemplos são genéricos; a lista real da loja não entra no repositório.

## Resumo

- O modelo atual já aceita quase toda a proposta. Faltam três coisas: característica opcional, "não se aplica" e juntar produtos repetidos.
- **Não dá para renomear antes de arrumar a busca.** Hoje quem digita `1757013` não acha "Pneu 175/70 R13".
- **Não dá para criar categoria nova antes de arrumar as Análises.** Elas leem as características do nome e têm as abas fixas no código.
- Duas categorias novas bastam: **Filtro** e **Fluidos e sprays**. Remold continua sendo categoria.
- O nome é sugerido pelas características, mas a pessoa pode mudar.

## 1. Categorias e características

"Cobrar" conta em Cadastros incompletos. "Opcional" aparece no cadastro, mas não conta. Nenhuma trava o salvamento.

| Categoria | Cobrar | Opcional | Para que serve |
|---|---|---|---|
| Pneu | Aro (número, "), Largura (número, mm), Perfil (número, %) | Marca (texto), Modelo ou linha (texto) | Achar a medida, casar com a nota, comprar |
| Pneu remold | As mesmas | As mesmas | As mesmas |
| Câmara de ar | Aro (número, "), Aplicação (lista: Carro, Moto) | Modelo ou medida (texto), Bico (texto), Serve até o aro (número, ") | Não vender câmara de carro para moto |
| Bateria | Amperagem (número, A), Marca (texto) | Polo positivo (lista: Direito, Esquerdo) | Filtrar no balcão; polo errado vira troca |
| Óleo | Viscosidade (texto), Uso (lista: Motor, Motor diesel, Transmissão, Direção hidráulica, Câmbio automático), Tipo (lista: Mineral, Semissintético, Sintético), Marca (texto) | Volume (número, L) | Não trocar óleo de motor por outro; comparar marcas |
| **Filtro** (nova) | Tipo (lista: Óleo, Ar, Combustível, Cabine), Serve em (texto) | Formato (lista: Blindado, Refil), Marca (texto) | Achar pelo carro do cliente |
| **Fluidos e sprays** (nova) | Tipo (lista: Fluido de freio, Radiador, Limpeza, Lubrificante) | Especificação (texto, ex.: DOT 4), Volume (número, ml), Marca (texto) | Separar do óleo na compra e na margem |
| Roda | Aro (número, "), Material (lista: Liga leve, Ferro) | Furação (texto, ex.: 4x100) | Saber se serve no carro |
| Outros | Nenhuma | Nenhuma | O que não tem grupo |

Regras de preenchimento:

- O código do fabricante vai no campo **Código**, que já existe, é único e entra na busca.
- "Conjunto" e "caixa" vão no campo **Unidade**, que já tem essas opções.
- Marca é texto, com sugestão das marcas já usadas. Lista fechada obrigaria a editar a categoria a cada marca nova, e o tipo de uma característica não muda depois de criado (Bateria já usa texto).
- Óleo: "5W-30", "80W". Sempre a mesma escrita.

### O que não vale virar coluna

| Informação | Onde fica |
|---|---|
| Caixa com 12 ou 24 | Fator da compra. O estoque conta sempre a garrafa |
| Importado | Não diz qual é. Trocar pela marca escrita no pneu |
| Garantia, data de fabricação | Mudam por peça ou por venda, não por produto |
| Índice de carga e velocidade | Só quando houver dois pneus iguais que diferem nisso |
| Veículo (Carro, Moto, Van...) | Já é campo fixo. Na câmara, a Aplicação é a que vale |
| Categorias "Transmissão" e "Peças" | Transmissão é um Uso do óleo. Peças só depois de saber o que há para pôr nela |

### Remold: categoria ou característica "Condição"?

**Recomendação: manter como categoria.**

| | Continuar categoria | Virar Condição (Novo, Remold) |
|---|---|---|
| Tela de Produtos | Já junta tudo na aba Pneus, com a coluna Tipo | Igual |
| Margem por categoria | Separa novo de remold sem mudar nada | Some a separação até as Análises agruparem por característica |
| O que comprar | A conta é por produto e já mostra a categoria | Mesma conta; precisa mostrar a condição, senão compra-se o errado |
| Nota fiscal | O NCM 4012 já sugere a categoria | Precisa sugerir a condição |
| Manutenção | Características definidas duas vezes | Uma vez só |

O único ganho seria não repetir a definição. Não paga a mudança. Se um dia houver pneu usado, entra como terceira categoria do grupo Pneus.

## 2. O que o modelo suporta e o que falta

Tamanho: P (até meio dia), M (um a dois dias), G (mais de dois), em trabalho de uma pessoa.

| Assunto | Situação hoje | O que fazer | Tamanho |
|---|---|---|---|
| Lista de opções | Existe | Nada. Sim/Não também sai como lista | - |
| Característica opcional | Não existe na prática: toda característica ativa conta como falta, mesmo com `obrigatorio = false`. E `obrigatorio = true` trava o salvamento | Coluna `cobrar` em `categoria_atributo` | M, junto com o próximo |
| "Não se aplica" | Não existe. "185 R14" não tem perfil e fica incompleto para sempre | Coluna `atributos_na text[]` em `produto`, com as chaves dispensadas. Não gravar texto dentro de um atributo numérico | M |
| Faixa de aro (13/14) | Não existe | Não criar tipo novo: "Aro" + "Serve até o aro". O filtro de aro precisa olhar os dois | P |
| Código do fabricante | `produto.codigo` existe, até 30 caracteres, único | Só preencher. A nota compara esse campo com o código do fornecedor e exige nome parecido, então não atrapalha | - |
| Caixa e fator | A nota fiscal já aprende o fator por fornecedor. A lista de compras não | Aceitar "2 cx 12" na lista | P, depois |
| Mudar nome, código e categoria em lote | A edição em lote só cobre custo, preço, mínimo e características | Comando de aplicação do PR 5 | M |
| Juntar repetidos | Não existe | Ver seção 4 | G |

Outros pontos achados no código:

- **Extração do nome:** câmara sem indicação vira "Carro" por padrão, o que é adivinhação. "80W" não é lido (só "W80"). "20570r15" não é lido. Um nome com duas medidas fica com a primeira, em silêncio.
- **Importação:** tudo que tem "óleo" no nome cai em Óleo, inclusive filtro de óleo e óleo de freio. É a origem das categorias erradas.
- **Nota fiscal:** a categoria sugerida vem do NCM, com nomes fixos no código. Faltam 8421.23 e 8421.31 (Filtro), 3819 e 3820 (Fluidos e sprays). Confirmar os códigos numa nota real.
- **Nome único:** o índice vale também para produto inativo. Desativar um repetido não libera o nome.

## 3. Nome: livre ou montado?

**Recomendação: sugerido pelas características e editável.** Um botão "Sugerir nome" no cadastro, e o nome continua sendo o texto gravado em `produto.nome`.

| | Livre (hoje) | Sugerido e editável | Sempre montado |
|---|---|---|---|
| Padrão de escrita | Nenhum | Bom | Total |
| Casos fora do padrão ("5.60-15") | Funciona | Funciona | Precisa de exceção |
| Nome único | Repete com outra escrita | A sugestão igual avisa do repetido | Dois produtos com poucos dados colidem e travam |
| Corrigir uma característica | Nome fica velho | Oferece o nome novo | Muda sozinho, sem a pessoa pedir |
| Implementação | - | P | G |

Modelos: `Pneu 175/70 R13 Marca Linha Remold`, `Câmara de ar aro 18 moto Modelo`, `Óleo motor 5W-30 sintético Marca 1 L`, `Óleo hidráulico Marca 1 L` (uso Direção hidráulica), `Filtro de óleo blindado Carro Marca CÓDIGO`, `Fluido de freio DOT 4`.

**Busca.** O balcão digita `1757013`. Produtos, venda, entrada e nota comparam só com nome e código, letra por letra. Com o nome em "175/70 R13", essa busca passaria a não achar nada. No servidor, "oleo" sem acento também não acha "Óleo". A busca precisa de uma regra única em `packages/shared`: sem acento, medida sem barras, viscosidade sem traço, e olhando também código e características.

**Lista de compras.** O casamento usa só o nome e trata "5w30" e "5W-30" como palavras diferentes. Na simulação, com os nomes novos, "óleo 5w30" passou a sugerir filtro de óleo. A nota fiscal já resolve isso; a mesma regra deve valer para as duas.

**Nota fiscal.** Pneu casa pela medida das características, então o nome novo não atrapalha. Os códigos aprendidos por fornecedor apontam para o produto, não para o nome.

**Histórico.** Vendas, compras e movimentos apontam para o produto e mostram o nome atual. O nome antigo fica na auditoria.

**Planilha e inventário.** Os dois comandos localizam o produto pelo nome. Depois da mudança, arquivos antigos de inventário não servem mais.

## 4. Juntar repetidos

Marca ou tipo diferente é outro produto. Caixa e garrafa podem ser o mesmo, com fator 12 ou 24. A decisão é sempre da pessoa, um par por vez, com a prateleira contada.

Numa transação, com motivo, travando os dois produtos em ordem de id:

1. A pessoa escolhe o que fica, o que sai, o fator e a **quantidade contada**.
2. AJUSTE leva o estoque do que sai a zero e outro AJUSTE leva o que fica à quantidade contada. Somar os dois estoques seria errado quando o mesmo item foi contado duas vezes. Nada é apagado do livro-razão.
3. O que sai é desativado e guarda `juntado_em` (o produto que fica) e `fator_juncao`. O nome recebe "(juntado)" para liberar o antigo.
4. Os códigos aprendidos por fornecedor passam para o que fica, com o fator multiplicado. Código e código de barras só passam se o destino estiver vazio e o fator for 1.
5. Auditoria nos dois produtos.

Cuidados:

- **O que comprar:** sem ajuste, as vendas antigas ficam no produto desativado e a demanda parece menor. A view `venda_linha` precisa somar no produto que fica: quantidade vezes o fator, e preço, preço de tabela e custo divididos por ele.
- **Cancelar venda antiga:** hoje a devolução iria para o produto desativado. Precisa ir para o que fica, com o fator.
- **Nota pendente** que aponta para o produto que sai: recusar a junção e dizer qual é a nota.
- **Junção em cadeia:** recusar destino já juntado e, ao juntar um produto que já recebeu outros, atualizar o destino deles.
- **Desfazer:** novos AJUSTES e reativar, também com motivo.

Como ficou (PR 6, migration 011):

- Página do produto, "Juntar com outro cadastro", só para o dono. Serviço em `backend/src/services/juncao.service.ts`.
- `juntado_em` aponta sempre para o destino final. O registro para desfazer (nome antigo, códigos, preço, cadeia) fica na auditoria, ação `JUNTAR`.
- O pedido leva o estoque que a pessoa viu: se alguém vendeu enquanto ela contava, é recusado.
- Desfazer pede a contagem dos dois, porque o que se vendeu depois da junção não diz de qual era. Vendas novas ficam no que ficou.
- O custo do que fica não muda na junção: as vendas importadas da planilha usam o custo atual do cadastro, e mudá-lo mudaria o lucro passado.
- O total de unidades vendidas muda com o fator (1 caixa passa a contar 12). Faturamento, custo e lucro não.

## 5. Plano em PRs

Nesta ordem. Os quatro primeiros não mudam nenhum dado da loja.

| PR | O que muda | Banco | Tamanho |
|---|---|---|---|
| 1. Busca única | Regra em `shared` usada em Produtos, venda, entrada, nota, assistente e lista de compras | Nada | M |
| 2. Análises pelas características | A API de margem devolve `atributos`; abas saem das categorias; apaga a extração repetida em `tabela-analise.ts` | Nada | M |
| 3. Opcional e "não se aplica" | Tela da categoria, cadastro, edição na tabela e Cadastros incompletos | Migration: `cobrar boolean NOT NULL DEFAULT true` e `atributos_na text[] NOT NULL DEFAULT '{}'` | M |
| 4. Extração e nota | Corrige as regras da seção 2, inclui os NCMs novos e o botão "Sugerir nome" | Nada | M |
| 5. Comando de aplicação | Lê um plano em JSON e aplica categorias, características, códigos e nomes | Nada na estrutura; muda dados quando rodado | M |
| 6. Juntar repetidos | Seção 4 | Migration: `juntado_em`, `fator_juncao` e nova `venda_linha` | G |

Por que esta ordem: o 1 e o 2 evitam que a busca e as Análises quebrem quando os nomes e as categorias mudarem. O 3 vem antes das características novas, senão todas contariam como falta. O 6 pode esperar, mas os produtos cujo nome sugerido coincide com o de outro só são renomeados depois dele.

### Comando de aplicação (PR 5)

- Fica em `backend/src/cli/aplicar-caracteristicas.ts`, porque a imagem de produção só tem o código compilado. Na VPS, use `scripts/ops/aplicar-caracteristicas.sh`.
- O plano fica **fora do git**, com valor de antes (`de`) e de depois (`para`) por campo, e o id de cada produto.
- Sem `--gravar`, só mostra a prévia, que percorre o mesmo caminho da gravação e desfaz no fim. Com `--gravar`, usa os mesmos serviços das telas, com o usuário dono e um motivo, tudo numa transação. A auditoria guarda antes e depois de cada produto e categoria.
- `--leva A` aplica categorias, características e códigos; `--leva B`, os nomes. A leva C nunca é aplicada, e um campo que está nela é recusado nas outras.
- Se algum valor já não for o `de`, para sem gravar nada e lista todos os casos. O mesmo vale para produto que não existe mais ou está desativado, nome ou código repetido e valor que a tela não aceitaria.
- Se tudo já está no `para`, diz que a leva já está aplicada. Se só uma parte está, para: alguém mexeu no cadastro depois do plano.
- No fim, prova que não mudaram a quantidade de produtos, o estoque, o preço e o custo de cada um, os movimentos, as vendas, o faturamento e o custo do vendido. Se algo mudar, desfaz.
- Grava o plano inverso na pasta do plano, antes de confirmar.

Formato do plano (valores fictícios):

```json
{
  "versao": 1,
  "categorias": {
    "novas": [{ "nome": "Filtro", "grupo": null, "atributos": [
      { "chave": "tipo", "rotulo": "Tipo", "tipo": "lista", "opcoes": ["Óleo", "Ar"], "sufixo": null, "obrigatorio": false, "cobrar": true }] }],
    "ajustes": [{ "categoria": "Pneu", "novosAtributos": [
      { "chave": "marca", "rotulo": "Marca", "tipo": "texto", "opcoes": null, "sufixo": null, "obrigatorio": false, "cobrar": false }] }]
  },
  "levaA": { "motivo": "Características dos produtos", "itens": [
    { "id": "ID-DO-PRODUTO", "produto": "Nome atual, só para as mensagens", "campos": {
      "categoria": { "de": "Óleo", "para": "Filtro" },
      "codigo": { "de": null, "para": "ABC123" },
      "atributos": { "tipo": { "de": null, "para": "Óleo" }, "viscosidade": { "de": "5W-30", "para": null } },
      "atributos_na": { "de": [], "para": ["formato"] } } }] },
  "levaB": { "motivo": "Nomes padronizados", "itens": [
    { "id": "ID-DO-PRODUTO", "produto": "Nome atual", "campos": { "nome": { "de": "Nome atual", "para": "Filtro de óleo Marca ABC123" } } }] },
  "levaC": { "aplicar": false, "itens": [{ "id": "ID-DO-PRODUTO", "camposFora": ["nome", "atributos.marca"] }] }
}
```

- `para: null` limpa. Ao trocar de categoria, o plano precisa limpar a característica que a nova não tem; senão, o comando para e diz qual é.
- `atributos_na` é a lista inteira das marcas "não se aplica". As chaves são as de [CATEGORIAS.md](CATEGORIAS.md).
- Categoria ou característica que já existe igual é aproveitada; diferente, para. O comando não muda definição que está em uso.
- Os nomes valem como estão no plano: o comando não os recalcula.
- O plano inverso usa mais dois campos: `categorias.remover` (apaga a categoria nova; se ela já ganhou outros produtos, só oculta) e `ocultarAtributos` nos ajustes. Característica não se apaga: fica oculta, e volta se o plano for aplicado de novo.

### Aplicar na produção

1. Responder às perguntas em aberto e fechar o plano. Só entra o que está marcado como certo ou já foi conferido.
2. Fazer o deploy dos PRs 1 a 5. O script de deploy já faz backup antes da migration.
3. Ensaiar numa cópia do banco e só depois gravar, com a loja fechada: passo a passo em [DEPLOY.md](DEPLOY.md), seção 13.
4. Fazer em duas levas: primeiro a A; a B alguns dias depois.
5. Repetidos: pela tela, um a um, depois de contar.

### Voltar atrás

- **Dados:** rodar o plano inverso, da leva B e depois da A. A auditoria mostra as duas mudanças.
- **Programa:** `scripts/ops/deploy.sh --voltar VERSAO`. As colunas novas têm valor padrão e a versão antiga convive com elas.
- **Banco inteiro:** restaurar o backup só em último caso, porque perde o que foi lançado depois dele.
- **Juntar repetidos:** não volta com a versão antiga, que ignoraria `juntado_em`. Desfazer pela própria tela.
