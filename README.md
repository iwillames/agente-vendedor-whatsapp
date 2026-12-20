# Agente vendedor no WhatsApp

Atende clientes finais pelo WhatsApp, monta o pedido e o envia ao ERP Cronos pela API EDI.
Do envio em diante o pedido segue o caminho que já existe: importação pelo robô, pesagem e faturamento manual.

Primeiro cliente: Frigorífico Bomfim.

## Situação (20/12/2026)

Fase de levantamento. Nada foi construído e nenhum pedido foi enviado ao Cronos.

## Decisões

- O pedido entra pela API EDI da Cronos (`POST /edi/pedido` e `POST /edi/itempedido`), não por gravação direta no banco.
- Haverá um vendedor exclusivo no Cronos para os pedidos do canal. A origem do pedido não é marcada.
- Cliente ainda não cadastrado pode pedir: o cadastro vai pela API (`POST /edi/cliente`), amarrado ao pedido.
- O acompanhamento usa `GET /edi/pedido/status/{codPed}`; depois de faturado, o XML da nota vem de `GET /edi/pedido/xmlnfe/{idmov}`.
- Desenvolvimento e testes em computador local; o local de produção (máquina na rede da Bomfim ou nuvem) é decidido na hora do piloto.
- Sem WhatsApp real nesta fase: a conversa é simulada numa tela local até haver número aprovado pela Meta.
- Importador próprio (substituir o robô do Cronos) fica só como contingência.

## Próximos passos

1. Catálogo: baixar produtos e as 6 tabelas de preço para um banco local (só leitura).
2. Montagem do pedido: tela que recebe a mensagem do cliente e devolve o pedido para conferência, sem enviar.
3. Um pedido de teste no Cronos, com acompanhamento de alguém da Bomfim.

## Pendências para o pedido de teste

- Código do vendedor novo.
- Filial e local de estoque da venda.
- Condição de pagamento e portador do canal.
- Tabela de preço do cliente final (1 a 6).
- Cliente e produto de teste.
- Atendimento inclui pessoa física (CPF) ou só CNPJ.

## Regras

- Senhas e chaves ficam no `.env`, fora do git.
- Dados de clientes e conversas ficam na pasta `dados/`, fora do git.
- Todo envio ao Cronos é registrado localmente (o que foi enviado, quando e a resposta).

## Documentos

- [Planejamento, versão 1 (04/12/2026)](docs/planejamento-v1-2026-12-04.md). Foi escrito prevendo gravação direta no banco; onde divergir das decisões acima, valem as decisões acima.
