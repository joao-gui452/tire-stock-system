# Análises e "o que comprar?" (fase 4)

Só o **dono** acessa (`/analises/*` e as telas `/comprar` e `/analises`): elas expõem custo, lucro e margem.

## Fonte dos dados
View `venda_linha` (migration 004): vendas novas (`venda_item` de vendas CONCLUÍDAS, com preço/custo congelados) + histórico importado da planilha e lançamentos avulsos de VENDA (custo = custo **atual** do produto, estimativa; sem preço de tabela histórico, por isso fora da análise de desconto). Vendas canceladas saem inteiras (não distorcem a data da demanda).

## Categorias e características
Margem, giro, comprar e descontos devolvem `categoria`, `categoriaId`, `atributos` e `medida` de cada produto (o cadastro de hoje, não o do dia da venda). As tabelas usam as abas e colunas de Produtos: categoria nova aparece sozinha assim que tem linha na tabela, e categoria oculta entra só no Resumo ou em "Todos". Os totais nunca dependem das características.

## Demanda dinâmica
`vendaDia = Σ peso × unidades(janela) / min(janela, diasHistorico)` para janelas acumuladas de 30/60/90 dias com pesos 0,5/0,3/0,2 (`backend/src/analises/config.ts`). Janelas curtas pesam mais = ritmo recente manda. Histórico curto não dilui a taxa.

## Sugestão de compra
- horizonte = prazo do fornecedor (ou `ANALISE_PRAZO_PADRAO_DIAS`) + `ANALISE_FOLGA_DIAS`.
- alvo = máx(vendaDia × horizonte, estoque mínimo); sugerido = ⌈alvo − saldo⌉, nunca negativo.
- **Crítico**: tem venda e (saldo 0 ou o saldo acaba antes do fornecedor entregar). **Atenção**: precisa comprar, mas ainda dá tempo. **OK**: não aparece.
- Saldo negativo (erro herdado da planilha) é tratado como 0 e avisado no motivo.
- Ordem: urgência, depois lucro potencial (preço de tabela − custo) × quantidade, depois nome.

## Margem, giro e resumo
- Cadastro juntado a outro (migration 011): as vendas dele contam no que ficou, com quantidade × fator e preço, tabela e custo ÷ fator. Faturamento, custo e lucro não mudam.
- Margem = lucro ÷ receita **só dos itens com custo**; receita sem custo aparece à parte.
- Giro = unidades vendidas no período ÷ saldo atual; "parado" = tem saldo e não vendeu; dinheiro parado = saldo × custo.
- Resumo: faturamento, lucro, margem, nº de vendas, ticket médio (só vendas registradas no sistema), descontos (tabela − cobrado) e os 5 motivos mais frequentes.
- Período em datas locais (`APP_FUSO_HORARIO`); padrão = últimos 30 dias.
