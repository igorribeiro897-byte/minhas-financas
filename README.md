# Minhas finanças

App web de finanças pessoais feito em HTML, CSS e JavaScript puro, sem dependências.

- Lançamento de receitas e despesas por categoria
- Saldo do mês, gráfico de gastos por categoria e comparação dos últimos 6 meses
- Orçamento mensal por categoria, com alertas
- Lançamentos recorrentes e parcelados
- Saldo inicial com data e situação de cada lançamento (pago ou previsto)
- Cartões de crédito: faturas por mês de vencimento, parcelas nas faturas seguintes e teto mensal de compras
- Projeção do saldo dia a dia para 12 meses, com o menor saldo de cada mês e alerta de saldo mínimo
- Plantões: hospitais com valor, dia de pagamento e atraso; a receita prevista cai no mês certo e o valor real é ajustado ao receber
- Funciona como app no celular (PWA): ícone na tela inicial e uso sem internet
- Backup em arquivo .json, exportação para planilha (CSV) e lembrete quando o último backup tem mais de 7 dias
- Metas de economia com quanto falta e quanto guardar por mês
- Modo escuro, visual pensado para celular e tablet
- Dados salvos no navegador (localStorage), com backup e importação em Ajustes

## Como usar

Publique a pasta em qualquer hospedagem estática com HTTPS (por exemplo, GitHub Pages) e abra no navegador. No celular, use “Adicionar à tela inicial”. Abrindo o `index.html` direto do disco o app funciona, mas sem o modo offline.

Os dados ficam apenas no navegador de cada aparelho. Use **Ajustes → Copiar backup** para guardar uma cópia.

## Dados e privacidade

Os dados ficam só no navegador (`localStorage`, chave `financas.dados`). Ao atualizar de uma versão antiga, o app converte os dados e antes guarda uma cópia intacta em `financas.copia.v<versão>`.

Este repositório é público: nunca coloque dados reais (backups, exportações) nele. O `.gitignore` já bloqueia arquivos de backup e CSV.

## Testes

A lógica de cálculo fica em `core.js` e tem testes automáticos com dados fictícios:

```bash
npm test
```

Não precisa instalar nada além do Node.js 18 ou mais novo.
