# Planejamento — Vendedor online via WhatsApp com gravação de pedidos no banco do Cronos

Versão 1 · 04/12/2026 · Frigorífico Bomfim

## 1. Objetivo

O cliente faz o pedido pelo WhatsApp e o pedido aparece no Cronos já digitado, pronto para pesagem e emissão de nota fiscal, sem ninguém redigitar.

A infraestrutura é própria e independente da API Cronos: o sistema recebe, organiza e aprova os pedidos, e grava o pedido aprovado direto na fila de pedidos do banco `dbPaf`, a mesma que os vendedores externos já usam.

## 2. Em que o plano se apoia (levantado em 04/12/2026)

- Os vendedores externos gravam pedidos nas tabelas `XIPS_PEDIDO` (cabeçalho) e `XIPS_ITENS` (itens). São cerca de 230 a 330 pedidos por dia útil, 297 mil desde 2021.
- Um robô do Cronos (usuário `Apollo2`) importa cada pedido em cerca de 1 minuto e cria o movimento. Não há validação por gatilho nessas tabelas: quem valida é o robô.
- Todos os pedidos caem no EDI do Cronos, que é onde são inicialmente processados; o pedido do WhatsApp segue o mesmo caminho, sem tratamento especial.
- O pedido importado não vira nota sozinho. Ele passa pelo controle de pesagem e, depois de pesado, é faturado manualmente, sempre (informado pela Bomfim em 04/12/2026). Ou seja, existe conferência humana entre o pedido e a nota fiscal.
- O número do pedido tem 12 dígitos: data (AAMMDD) + 3 dígitos do vendedor + sequencial de 3.
- A situação do pedido pode ser acompanhada pela API (`/edi/pedido/status/{codPed}`) ou lendo a tabela `Movimento` pelo campo `NumPedidoPalm`.
- O cadastro de produtos pela API está fora do ar, então catálogo, preço e estoque serão lidos direto do banco.

Gravar nessa fila não é o mesmo que gravar nas tabelas internas do ERP: é a porta de entrada que já existe para pedidos externos. Ainda assim é um uso sem suporte formal da Cronos (ver riscos).

## 3. Arquitetura

```
Cliente (WhatsApp)
      │
      ▼
WhatsApp Business (API oficial da Meta)
      │  webhook HTTPS
      ▼
┌──────────────────────── Servidor próprio ────────────────────────┐
│ 1. Receptor de mensagens  → guarda tudo no banco próprio         │
│ 2. Assistente de IA       → entende o pedido, tira dúvidas       │
│ 3. Regras                 → cliente, crédito, preço, corte       │
│ 4. Painel do vendedor     → aprova, corrige ou recusa            │
│ 5. Gravador Cronos        → insere em XIPS_PEDIDO / XIPS_ITENS   │
│ 6. Acompanhamento         → lê a situação e avisa o cliente      │
│ 7. Sincronizador          → copia clientes, produtos e preços    │
└───────────────┬──────────────────────────────────────────────────┘
                │ rede interna (SQL Server 10.10.200.10)
                ▼
        dbPaf → robô Apollo2 → movimento no Cronos → pesagem → NF-e
```

### Onde roda

O banco do Cronos só é alcançável pela rede interna, e o WhatsApp precisa de um endereço público com HTTPS. Duas formas de resolver:

| Opção | Como | Quando escolher |
|---|---|---|
| A. Servidor dentro da Bomfim (recomendada) | Uma máquina ou VM na rede da Bomfim, com um túnel de saída (por exemplo, Cloudflare Tunnel) para receber o webhook. Nenhuma porta aberta no firewall. | Projeto só da Bomfim; mais simples e mais barato. |
| B. Nuvem + VPN | Servidor na nuvem ligado à rede da Bomfim por VPN. | Se o sistema for atender outras empresas. |

### Peças

- **Banco próprio (PostgreSQL):** conversas, pedidos, fila de envio, cópia do catálogo, apelidos de produtos, vínculo telefone–cliente, registro de tudo o que foi gravado no Cronos.
- **Assistente de IA (Claude):** interpreta a mensagem, casa com o catálogo e com o histórico do cliente, pergunta quando há dúvida. Nunca grava nada sozinho no Cronos; só propõe o pedido.
- **Painel web:** fila de pedidos para o vendedor aprovar, tela de clientes e de apelidos de produtos, histórico e erros.
- **Gravador Cronos:** único componente com permissão de escrita no `dbPaf`.

## 4. Gravação do pedido no banco

### Regras de segurança da gravação

1. **Login exclusivo no SQL Server**, com `INSERT` apenas em `XIPS_PEDIDO` e `XIPS_ITENS` e `SELECT` apenas nas tabelas de leitura necessárias. O login `master` (administrador) não é usado pelo sistema.
2. **Uma transação por pedido:** cabeçalho e itens são gravados juntos; se algo falhar, nada entra. Isso também impede o robô de pegar um pedido pela metade.
3. **Sem alterar nem apagar.** O sistema só insere. Correção ou cancelamento de pedido já importado é feito no Cronos, por uma pessoa.
4. **Sem repetição:** antes de inserir, confere se o `codPed` já existe; o número é reservado no banco próprio.
5. **Validação antes de gravar:** cliente existe e está ativo, produto existe e está ativo, condição de pagamento, portador, filial e local de estoque válidos, preço dentro da tabela.
6. **Registro completo:** cada gravação fica guardada no banco próprio (quem aprovou, quando, o que foi enviado).

### Preenchimento

- **Vendedor:** um vendedor exclusivo para pedidos via WhatsApp (definido pela Bomfim em 04/12/2026), cadastrado no Cronos com código interno de 3 dígitos. Todos os pedidos do canal usam esse código, e a numeração (AAMMDD + código + sequencial) fica sem conflito com os aplicativos dos outros vendedores.
- **Cabeçalho (`XIPS_PEDIDO`):** código do pedido, vendedor, cliente, condição de pagamento, portador, desconto, valor total, datas, observação, filial, local de estoque, situação inicial e data de inserção.
- **Itens (`XIPS_ITENS`):** código do pedido, produto, quantidade, valor unitário, desconto, valor total, tabela de preço, unidade, situação inicial.
- **Demais colunas:** as tabelas têm dezenas de colunas além dessas. O preenchimento exato será copiado de pedidos reais recentes dos vendedores externos, coluna por coluna, na fase de homologação.

### Homologação (antes de qualquer pedido real)

1. Mapear coluna por coluna um pedido real recente (cabeçalho e itens) e as chaves e campos obrigatórios das duas tabelas.
2. Combinar com a Bomfim um cliente e um produto de teste.
3. Inserir um único pedido de teste, com alguém da Bomfim acompanhando no Cronos.
4. Verificar: o robô importou? Aparece para a pesagem como os pedidos dos vendedores externos? O que acontece com produto sem estoque, cliente bloqueado, preço divergente?
5. Cancelar o teste no Cronos e documentar o resultado.

## 5. Leitura do banco (catálogo e clientes)

O sincronizador copia para o banco próprio, a cada poucos minutos:

- produtos ativos, unidade, peso médio da caixa quando houver;
- tabelas de preço e a tabela de cada cliente;
- estoque por filial e local;
- clientes, telefones, condição de pagamento, portador, vendedor responsável e situação de crédito.

As tabelas de produto, preço e estoque do `dbPaf` ainda não foram mapeadas; isso entra na Fase 0. Clientes, crédito e histórico de compras também podem vir da API, que já funciona para esses dados.

## 6. Fluxo do pedido

1. **Identificação:** o número de WhatsApp é procurado no vínculo telefone–cliente. Número desconhecido não faz pedido: é encaminhado a um vendedor humano, que cadastra o vínculo.
2. **Entendimento:** a IA monta a lista de itens usando catálogo, apelidos e o que o cliente costuma comprar. Em caso de dúvida, pergunta.
3. **Conferência:** crédito, pedido mínimo, horário de corte e estoque.
4. **Confirmação do cliente:** resumo com itens, quantidades e valor estimado, deixando claro que o valor final depende da pesagem.
5. **Aprovação do vendedor** no painel (obrigatória no início).
6. **Gravação** em `XIPS_PEDIDO` e `XIPS_ITENS`.
7. **Acompanhamento:** o sistema confirma a importação pelo robô e avisa o cliente; quando a nota sair, envia número, valor final e, se desejado, o XML ou o DANFE.

## 7. Fases

| Fase | Entrega | Grava no Cronos? |
|---|---|---|
| 0. Levantamento e homologação | Mapa das tabelas, login restrito, um pedido de teste validado, respostas da Bomfim e da Cronos | Um pedido de teste |
| 1. Base | Servidor, banco próprio, número de WhatsApp aprovado, receptor de mensagens, sincronizador de catálogo e clientes | Não |
| 2. Atendente de consultas | O cliente consulta pelo WhatsApp: situação do pedido, nota, títulos em aberto, preço | Não |
| 3. Pedidos com aprovação | IA monta o pedido, o vendedor aprova no painel, o sistema grava; grupo piloto de poucos clientes | Sim, com aprovação humana |
| 4. Automação | Pedidos de clientes e itens de baixo risco entram sem aprovação; avisos de nota automáticos | Sim |
| 5. Expansão | Todos os clientes, relatórios, eventual uso por outras empresas | Sim |

Cada fase só começa quando a anterior estiver estável. As fases 1 e 2 não dependem de gravação e podem começar em paralelo à Fase 0.

## 8. Riscos e como tratar

| Risco | Tratamento |
|---|---|
| **Pedido errado entra na fila de pesagem.** O robô importa em cerca de 1 minuto, mas a nota só sai depois da pesagem e do faturamento manual, então o erro não vira documento fiscal sozinho. O custo é separar e pesar mercadoria indevida, ou o erro passar despercebido no faturamento. | Confirmação do cliente e aprovação do vendedor antes de gravar; começar com piloto. |
| **Sem suporte da Cronos** para gravação direta; uma atualização do ERP pode mudar as tabelas. | Avisar a Cronos e, se possível, obter o aval por escrito; gravador isolado e pequeno; teste automático após cada atualização do ERP; a API EDI fica como alternativa (grava nas mesmas tabelas). |
| **Acesso ao banco de produção.** | Login restrito, servidor na rede interna, senhas fora do código, registro de toda gravação. |
| **IA entende errado** (produto parecido, caixa em vez de quilo). | Confirmação do cliente, aprovação do vendedor, apelidos cadastrados, limites de quantidade e valor por pedido. |
| **Cliente inadimplente pedindo pelo canal.** | Regra de crédito definida pela Bomfim e aplicada antes da gravação. |
| **Dados de clientes (LGPD).** | Guardar só o necessário, acesso com senha ao painel, backup, contrato definindo responsabilidades. |
| **Conta de WhatsApp suspensa.** | Usar a API oficial, só responder a quem chamou, modelos de mensagem aprovados. |
| **Servidor ou internet da Bomfim fora do ar.** | Fila no banco próprio com reenvio; aviso ao vendedor quando um pedido não for gravado. |

## 9. Decisões e pendências

**Da Bomfim / suas**

- Autorizar formalmente a gravação na fila de pedidos.
- Cadastrar no Cronos o vendedor exclusivo do WhatsApp e informar o código.
- Número de WhatsApp dedicado e conta Meta Business.
- Regra de crédito: bloquear, avisar ou mandar para aprovação.
- Tabela de preço por cliente e se o canal pode dar desconto.
- Horário de corte, pedido mínimo e quem aprova os pedidos no painel.
- Onde fica o servidor (opção A ou B).
- Clientes do piloto.

**A descobrir na Fase 0**

- Confirmar no teste que o pedido do WhatsApp chega ao EDI e é processado igual aos dos vendedores externos. Não é preciso marcar que veio do WhatsApp (definido pela Bomfim em 04/12/2026).
- Se o robô `Apollo2` importa pedidos do novo vendedor do WhatsApp sem configuração adicional.
- O sequencial do número do pedido tem 3 dígitos (até 999 pedidos por dia para o vendedor do canal); suficiente para o volume atual, mas é o limite a observar.
- Como cancelar ou corrigir um pedido importado antes da pesagem.
- Qual aplicativo os vendedores externos usam e se ele tem regras que o robô espera (campos, tabelas de preço).
- Tabelas de produto, preço e estoque no `dbPaf`.

## 10. Importador próprio (avaliado em 04/12/2026)

Avaliou-se substituir o robô `Apollo2` por um importador próprio, que criaria o movimento direto nas tabelas do Cronos. É tecnicamente possível, mas não é recomendado agora:

- O robô atual já importa em cerca de 1 minuto, sem custo e sem manutenção nossa.
- Importar significa gravar em `Movimento` (240 colunas, cerca de 74 preenchidas pelo robô) e `ItensMov` (117 colunas), nas tabelas centrais do ERP.
- O número interno do movimento (`IdMov`) não é gerado pelo banco; quem gera é o programa Cronos. Um segundo gerador concorrendo com os usuários pode duplicar ou travar lançamentos.
- A regra de importação não está no banco (nenhuma rotina SQL faz isso); está dentro do programa do robô, e não há como lê-la. Seria preciso deduzir impostos, natureza de operação, bloqueios de crédito e preços por comparação.
- Os gatilhos dessas tabelas mexem em estoque, totais, financeiro e auditoria. Um registro incompleto pode desbalancear o estoque ou gerar erro só na hora de faturar.

Fica como plano de contingência, a reavaliar apenas se o robô deixar de atender (por exemplo, se não aceitar o vendedor do WhatsApp ou se for desativado).

## 11. Custos recorrentes a prever

- Servidor (máquina na Bomfim ou nuvem) e backup.
- WhatsApp Business: cobrança da Meta por conversa ou mensagem, conforme a tabela vigente.
- Uso da IA, proporcional ao volume de mensagens.
- Domínio e túnel ou VPN.
- Manutenção: acompanhamento, ajustes de apelidos e regras, revisão após atualizações do ERP.

## 12. Modelo comercial e prospecção ativa (acrescentado em 04/12/2026)

- O Apollo é operado por outra pessoa, que cadastra e libera vendedores. Pedir a inclusão de mais um vendedor (o vendedor automático do WhatsApp) e aproveitar a infraestrutura existente.
- O vendedor automático também prospecta: procura clientes e oferece produtos, além de receber pedidos.
- Objetivo comercial: parceria de comissão sobre as vendas feitas pelo vendedor automático.
- Pontos a fechar no acordo de comissão: base de cálculo (faturado após pesagem, não o pedido), devoluções, inadimplência, percentual por produto ou tabela, carteira de clientes (quais clientes contam como do vendedor automático), relatório de apuração.
- Pontos técnicos novos: regras do WhatsApp para mensagem iniciada pela empresa (opt-in e modelos aprovados), cadastro de cliente novo no Cronos, aprovação de crédito, forma de envio do pedido pelo canal do Apollo (a confirmar com quem o opera).
