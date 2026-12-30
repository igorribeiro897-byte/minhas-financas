# Minhas finanças

App web de finanças pessoais feito em HTML, CSS e JavaScript puro, sem dependências.

- Lançamento de receitas e despesas por categoria
- Saldo do mês, gráfico de gastos por categoria e comparação dos últimos 6 meses
- Orçamento mensal por categoria, com alertas
- Lançamentos recorrentes e parcelados
- Saldo inicial com data e situação de cada lançamento (pago ou previsto)
- Cartões de crédito: faturas por mês de vencimento, parcelas nas faturas seguintes e teto mensal de compras
- Estorno na fatura: receita lançada em um cartão abate da fatura; não conta como receita nem entra no saldo da conta, e o crédito que sobrar passa para a próxima fatura
- Reserva do teto na previsão (opcional): desconta o que ainda falta gastar do teto de cada mês, no cartão escolhido
- Parcelas já contratadas: valor das faturas futuras de compras feitas antes do app (entra na fatura e na projeção, não no teto nem nos gastos do mês)
- Mês atual e futuros na tela inicial: sobra prevista, com recorrentes que ainda vão entrar e faturas que vencem no mês
- Projeção do saldo dia a dia para 12 meses, com o menor saldo de cada mês e alerta de saldo mínimo
- Plantões: hospitais com valor, dia de pagamento e atraso; a receita prevista cai no mês certo e o valor real é ajustado ao receber
- Escala de plantões: calendário mensal (semana começa no domingo) com uma bolinha por plantão na cor do hospital, legenda e resumo do mês por hospital (plantões, horas e valor); tocar no dia mostra os plantões com Editar, Excluir e Adicionar
- Plantão com início, duração (6, 12, 24 h ou outra, com padrão por hospital) e situação agendado/feito; o noturno pertence ao dia em que começa; aviso quando dois plantões se sobrepõem
- Repetição: diária, semanal (vários dias, a cada N semanas), mensal no mesmo dia ou na mesma posição, ou a cada N dias; termina numa data ou após N vezes, com prévia para desmarcar datas; ao editar/excluir escolhe só este, este e os próximos ou todos, e pergunta antes de mexer em mês já recebido
- Estimativa do mês: total esperado de um hospital que não vira bolinha; quando há plantões lançados no mesmo mês vale a soma deles (nunca os dois) e o app mostra quanto falta
- Imposto das NFs de plantão (Ajustes): plantões do mês M viram NF em M+1 e o imposto vence em M+2, dia 20 (percentual, dia, meses e categoria ajustáveis). O app lança um previsto por mês ("imp-AAAA-MM") com 15% da soma dos plantões dos hospitais marcados com "Emito NF por este hospital"; adota os "imp-" que já existem, nunca mexe em pago ou ajustado à mão e não cria nada antes do primeiro mês escolhido
- Funciona como app no celular (PWA): ícone na tela inicial e uso sem internet
- Backup em arquivo .json, exportação para planilha (CSV) e lembrete quando o último backup tem mais de 7 dias
- Metas de economia com quanto falta e quanto guardar por mês
- Modo escuro, visual pensado para celular e tablet
- Dados salvos no navegador (localStorage), com backup e importação em Ajustes
- Sincronização opcional entre aparelhos (Supabase), com login por e-mail e senha e criptografia de ponta a ponta

## Como usar

Publique a pasta em qualquer hospedagem estática com HTTPS (por exemplo, GitHub Pages) e abra no navegador. No celular, use “Adicionar à tela inicial”. Abrindo o `index.html` direto do disco o app funciona, mas sem o modo offline.

Sem a sincronização, os dados ficam apenas no navegador de cada aparelho. Use **Ajustes → Baixar backup** para guardar uma cópia.

## Dados e privacidade

Os dados ficam só no navegador (`localStorage`, chave `financas.dados`). Ao atualizar de uma versão antiga, o app converte os dados e antes guarda uma cópia intacta em `financas.copia.v<versão>`.

Este repositório é público: nunca coloque dados reais (backups, exportações) nele. O `.gitignore` já bloqueia arquivos de backup e CSV.

## Sincronização entre aparelhos

Opcional, em **Ajustes → Sincronização entre aparelhos** (`sync.js`, sem bibliotecas externas).

- **Login** com e-mail e senha no Supabase Auth.
- **Criptografia no aparelho:** os dados são cifrados com AES-256-GCM antes de sair do aparelho. A chave vem de uma frase-senha (PBKDF2-SHA256, 600 mil iterações) que nunca é enviada nem salva; no aparelho fica só a chave derivada, não exportável, no IndexedDB. Se a frase-senha for esquecida, os dados da nuvem não podem ser recuperados.
- **Banco:** uma linha por usuário na tabela `financas`, com RLS (cada conta só lê e grava a própria linha), permissões só para `authenticated` e uma versão que precisa avançar de 1 em 1 (um aparelho desatualizado não sobrescreve a nuvem).
- **Proteções:** baixa um backup .json antes da primeira sincronização; um aparelho vazio nunca sobrescreve a nuvem; mudanças em itens diferentes são juntadas, e o mesmo item mudado em dois aparelhos faz o app perguntar qual versão fica.

A URL do projeto e a chave *publishable* no código são públicas por natureza. Chaves secretas (`service_role`/`secret`) e a senha do banco nunca devem entrar no repositório.

## Testes

A lógica de cálculo (`core.js`) e a de sincronização e criptografia (`sync.js`) têm testes automáticos com dados fictícios:

```bash
npm test
```

Não precisa instalar nada além do Node.js 18 ou mais novo.
