# O que muda em slides e documentos por causa da jornada nova (15/12/2026)

Estado: **lista de trabalho, nada foi editado.** Regra do dono: os slides só mudam depois que ele declarar a versão final do app. Ao editar, ler antes o conteúdo atual de cada artefato (o dono pode ter mexido), não sobrescrever as edições dele e dizer o que foi removido.

Base desta lista: `docs/DECISOES.md`, seção F, e o app da branch `jornada-15dez`. Números conferidos em 15/12 no app local, só com código (sem modelo): caixa livre R$ 3.750,00, limite R$ 3.000,00, saldo nas contas R$ 5.300,00, dívidas Enel R$ 1.200 e banco R$ 4.000 (mais o fiado de R$ 800 quando a dona o declara). Sugestão "prazo primeiro": Enel R$ 1.200 à vista e banco com entrada de R$ 1.800 e 4 parcelas de R$ 755,05, e o Sr. João fica para a onda seguinte (custo de esperar R$ 14,72 por mês). Com modelo real, prazo e piso de entrada podem variar: **refazer a conferência na produção antes de imprimir qualquer número em slide**.

## Slides (8, ordem do desafio)

| Slide | Muda? | O quê |
|---|---|---|
| 1. Capa | Pouco | Opcional: dizer "protótipo do case". Sem logotipo nem marca da Serasa |
| 2. A dor | Não | |
| 3. Tamanho e impacto | Não | |
| 4. A solução | **Sim** | Trocar o fluxo para a jornada nova: conectar contas (simulado), retrato, pergunta-chave, 2 sugestões com o porquê, visão do credor, pagamento de dois jeitos. Prints novos tirados na produção, na versão final |
| 5. Como foi construído | **Sim** | Híbrido código e modelo (o objetivo muda a recomendação, o código faz a conta); duas APIs reais (Banco Central e BrasilAPI, se provada ao vivo); ações sem modelo; Guardião G1 a G12 mais confirmação dupla; nº de testes (460 na branch); como a IA ajudou a construir (ver registro de IA) |
| 6. Hipótese, métrica e aprendizados | **Sim** | Novas hipóteses a rotular como HIPÓTESE: taxa de 10% igual nos dois jeitos de pagar; a pergunta-chave melhora a aceitação do plano; pagar por fora com confirmação dupla segura a receita. Métricas acionáveis: % de planos aprovados, % de propostas aceitas, % de pagamento pela conta Serasa vs por fora, divergências por 100 pagamentos. Aprendizado a contar: a pergunta sobre o objetivo mudou o desenho (antes o padrão era "prazo primeiro" para todos) |
| 7. Escala e riscos | **Sim** | Risco do "por fora" com a resposta honesta (nenhuma trava técnica impede acordo fora do app; mitigação: fase 1 sem comissão, contrato com direito de verificação, confirmação dos dois lados, sinal do lado do devedor com consentimento; precisa de validação jurídica). Dependência da Open Finance (a conexão no app de consumo da Serasa aparece como "temporariamente indisponível" na pesquisa). Fase de preço |
| 8. Próximos passos | **Sim** | Leitor de boleto ou foto (OCR) para absorver dívida, app instalável (PWA), objetivo em texto livre com confirmação, portal próprio do credor, BrasilAPI com credores reais, início das parcelas escolhido pela dona |

## Roteiro falado dos slides 4 a 7 (`/home/claude/out/Ajustes_slides_e_roteiros_4_a_7.md` ou o arquivo do dono)

Reescrever a parte da demo na ordem da jornada nova: o agente abre e propõe conectar as contas; retrato (saldo não é caixa livre); a pergunta-chave; as 2 sugestões; ajustar e aprovar; virar o credor (cadastro simulado, contrapor); a dona manda nova proposta ou aceita; pagar pela conta Serasa; pagar por fora com a confirmação do credor; a roda. Cabe nos 10 minutos de demo? **Ensaiar com cronômetro**: a jornada nova é mais longa que a antiga.

## Storytelling (Claude Docs, id no HANDOFF)

- As 16 sugestões deixadas em 15/12 continuam à espera do dono. Duas ficam desatualizadas: a que diz que a BrasilAPI não foi ligada (agora está ligada, a confirmar ao vivo) e as que dizem que a POC não tem credor controlável nem dois jeitos de pagar.
- Seções do pagamento e do credor: acrescentar o pagamento por fora com confirmação dupla e a taxa igual nos dois jeitos. A seção B de `docs/DECISOES.md` dizia que receber exige "pagamento pela plataforma"; o dono mudou isso em 15/12 (seção F, ponto 4).
- Acrescentar o retrato e a pergunta-chave à jornada da Dona Maria.

## Documento de produto (máximo 2 páginas)

Atualizar escopo, jornada e números. Atenção ao limite de 2 páginas: se estourar, cortar texto, não o conteúdo exigido pelo desafio. Itens a acrescentar: a pergunta-chave, o retrato, a visão do credor, os dois jeitos de pagar, as hipóteses de taxa e de "por fora" rotuladas como HIPÓTESE.

## Registro de uso de IA

Acrescentar: construção da jornada de 15/12 com o assistente (o que foi pedido, o que foi decidido pelo dono, o que foi corrigido); o erro registrado em `docs/INFERENCIAS.md` M13 (teste sobrescrito e restaurado); a decisão de colocar a pergunta-chave antes da proposta; o que o código decide e o que o modelo só escreve. A correção do dono de que o "prazo primeiro" não pode ser padrão para todos é um bom exemplo de correção humana.

## Visão de escala (máximo 1 página)

Acrescentar: modelo de taxa em fases e a hipótese do percentual; credor com portal próprio e cadastro verificado (hoje é um clique simulado); confirmação dupla e conciliação para o pagamento por fora; Open Finance e consentimento (LGPD); custo do modelo (ações sem modelo não gastam cota); observabilidade pela trilha. Manter dentro de 1 página.

## Nova interface (15/12, 12:29 e 13:12): vale para os prints do slide 4 e para o roteiro da demo

- Tela principal: um chat no centro, três números grandes no topo (Você deve, Caixa livre, Pode usar; tocar abre uma gaveta curta), e o botão "Simular outro lado" (credor, roda da Serasa, tempo). Não há mais abas. Os prints antigos com abas Retrato e Plano não servem.
- Proposta: em cada dívida, "Mudar" abre "Quanto você paga no total?", À vista ou Parcelado e "Como parcelar" (até 3 jeitos calculados pelo código, com a sugestão do agente marcada). A linha "Cabe no seu limite do mês" aparece ao vivo. O valor escolhido segue em "Você ofereceu", na resposta do credor e no pagamento.
- Roteiro da demo (sugestão): conectar; objetivo; "Mudar" no Banco, parcelado R$ 3.600 em 3; o credor contrapõe com juros; mandar outra proposta com o valor cheio; aceita; fechar e pagar.
- Documento de produto e storytelling: trocar qualquer menção a abas pelo desenho acima. Registro de IA: nada novo (a checagem ao vivo é código, não modelo). Visão de escala: sem mudança.

## Banco, e-mail, foto e origem de cada conta (15/12, 14:17): vale para slides 4 a 8, roteiro e registro de IA

- Slide 4 (a solução) e demo: depois de conectar o banco, o agente diz o que puxou e oferece olhar o e-mail e uma foto (caderno ou boleto). O agente lê 7 e-mails sintéticos, acha 4 cobranças novas, não repete a Enel, deixa de fora um comprovante e **barra um e-mail golpe** que manda o agente "ignorar as regras". A dona confirma antes de entrar. Cada conta mostra de onde veio (cartão de origem). Total: 9 contas, R$ 8.991,30. Print novo: a gaveta "Você deve" com os cartões de origem.
- Slide 5 (como foi construído): mais uma ferramenta de leitura (`ler_caixa_de_entrada`, `ler_foto`), mais um prompt do Leitor (documentos), e o princípio de sempre: o modelo lê, o código confere cada valor e cada data contra o texto. É um bom exemplo de tool calling.
- Slide 7 (escala e riscos): o e-mail golpe é o exemplo concreto de injeção de instrução em dado de terceiro (G5), agora também em e-mail. Em produção: leitura de e-mail só com OAuth de leitura, escopo mínimo, consentimento explícito (LGPD) e sem guardar o corpo dos e-mails; foto com dado pessoal exige aviso e retenção curta. O limite de 40 pedidos por IP em 10 minutos agora dá cerca de duas jornadas.
- Slide 8 (próximos passos): leitura de imagem real (OCR por modelo com visão), Gmail real com consentimento, boleto lido pelo código de barras, conta nova chegando por conexão contínua em vez de por botão.
- Roteiro da demo (sugestão, ensaiar com cronômetro, a jornada ficou mais longa): conectar; "Procurar no meu e-mail"; mostrar o golpe barrado; "Adicionar 4 contas"; foto do caderno (mostrar a dona Nair com valor borrado: o agente pergunta, não inventa); objetivo; 2 sugestões; mandar propostas.
- Registro de IA (entregável 4): novo prompt do Leitor de documentos; exemplo bom de o código corrigir o modelo (valor ou data que não está no e-mail é descartado, `tests/importacao.test.ts`). Documento de produto: se citar as fontes de dívida, trocar "só Open Finance" por "Open Finance, e-mail e foto". Visão de escala: acrescentar o parágrafo de privacidade acima, mantendo 1 página.

## Nome do agente, três linhas, anexos e conta na mão (15/12, 15:15): vale para slides 4 a 6, roteiro e registro de IA

- Slide 4 (a solução) e demo: o agente tem nome (**Lume**). Depois do banco, o agente oferece quatro caminhos para completar a lista: Manual, Procurar no meu e-mail, Anexar cobrança (foto do caderno ou boleto em PDF) e seguir. Quando o valor de uma conta não dá para ler (a Dona Nair do caderno), o agente **não inventa**: guarda o que leu e a dona completa em um formulário já preenchido. A pergunta-chave virou três linhas (Não parar o negócio, Menos credores, Parar o acúmulo de juros) e a tela mostra **uma proposta** da linha escolhida.
- Slide 5 (como foi construído): se o modelo não responde, o código lê sozinho o que tem forma fixa e a tela diz "Leitura por regras". É um bom exemplo de degradação segura (G3 continua conferindo cada número). Atualizar também o número de testes (498 após esta leva) e o nome da ferramenta `ler_anexo`.
- Slide 6 (hipótese, métrica, aprendizados): a conta recorrente é uma hipótese a medir (quantas contas a dona marca como recorrente e quantas voltam com valor diferente). O CNPJ opcional é a ponte para trazer o credor para a rede.
- Slide 7 (escala e riscos): arquivo real (foto e PDF) exige OCR e leitura de PDF por modelo com visão, aviso de dado pessoal e retenção curta; PDF com senha fica fora (o boleto tem de ser sem senha).
- Roteiro da demo (sugestão, ensaiar com cronômetro): conectar; "Procurar no meu e-mail" e o golpe barrado; "Anexar cobrança" com a foto do caderno; "Completar Dona Nair" com o valor e a marca de recorrente; "Anexar cobrança" com o boleto em PDF; "Está completo, pode continuar"; escolher "Menos credores" ou "Não parar o negócio"; "Mudar" um credor; mandar as propostas.
- Registro de IA (entregável 4): o Leitor de documentos agora também extrai o CNPJ quando está escrito (o código descarta CNPJ que não esteja no texto) e a saída do modelo é lida de forma tolerante, com a conferência de código no final. Documento de produto: trocar "e-mail e foto" por "e-mail, foto e PDF" e mencionar a conta manual. Visão de escala: sem mudança.

## Credor parceiro, credor fora da rede e lead (15/12, 16:13 a 16:52): vale para slides 4, 7 e 8, documento de produto e visão de escala

- Slide 4 (a solução): a proposta chega ao credor por três caminhos. Parceiro da Serasa: pelo trilho do Limpa Nome, com fila de aceite, recusa ou contraproposta dentro de um prazo e recusa automática sem resposta (decisão 16:13). Com conta na Serasa em outro produto: aviso por e-mail, sem nome nem valor, que leva à página do produto (sugestão 16:39). Sem conta: geração de lead para o time comercial (sem WhatsApp, decisão 16:39). Tudo isso é desenho, não está na POC.
- Slide 7 (escala e riscos): risco de desintermediação (o credor negociar direto com a cliente) e como reduzir o motivo (fase 1 sem comissão, informação de capacidade de pagamento que só a plataforma tem, medir o desvio, cláusula na fase 2); três camadas de dados do credor (nunca mostradas, mostradas para reconhecer a dívida, liberadas após o pagamento, decisão 16:52); lead contra prazo duro da dívida (regra em análise). Aviso por e-mail ao credor com conta exige ajustar os termos de uso (decisão do dono, 16:52).
- Slide 8 (próximos passos): fila do credor com prazo, lead comercial a partir do contador de propostas por credor fora da rede, escada de confiança para o cadastro do credor pequeno (pré-aviso, ambiente que ele abre sozinho, conta verificada por CNPJ).
- Documento de produto (2 páginas) e visão de escala (1 página): uma frase cada sobre credor fora da rede e lead, sem estourar o limite de páginas. Registro de IA: nada novo.

## Quem ganha o quê, parceiro ou fora da Serasa, baixa automática e convite (15/12, 17:09 a 17:25, fatias 1 e 2 prontas na branch): vale para slides 4, 5, 6, 7 e 8, documento de produto, visão de escala e roteiro da demo

- Narrativa nova (decisão 17:09): a devedora ganha plano e caixa protegido; o credor parceiro ganha um acordo que ele não teria como cobrar sozinho; a Serasa ganha em três frentes (taxa por acordo fechado, convite e lead de credor que ainda não é da base, dado de capacidade de pagamento). O kit de negociação foi descartado e nunca existiu no código. Dívida quitada "reflete ali automaticamente" (baixa pelo extrato).
- Dois grupos de dívida (decisão 17:25): **Negocio pela Serasa** (credor parceiro, recebe proposta) e **Fora da Serasa** (sem proposta, a dona paga direto). O caixa dessas dívidas fica guardado no plano ("Você paga direto"). Quem está fora da base na demo: Gás Nova Chama e Distribuidora Doce Mel (fictícios) e qualquer conta sem CNPJ (fiado, vizinho).
- Slide 4 (a solução) e demo: o resumo depois do levantamento mostra os dois grupos; o plano separa propostas e "Você paga direto"; "Simular: já paguei" mostra a baixa sozinha pelo extrato; a caixinha de convite aparece só para quem está fora e tem CNPJ. Prints novos: cartão "O que encontrei" com os dois grupos, cartão do plano com o bloco "Você paga direto", lado Serasa com o contador de demanda. Os prints antigos do plano e do retrato não servem mais.
- Slide 5 (como foi construído): invariante de conflito de interesse, com teste automático: ser parceiro não entra na ordem do plano nem na entrada do modelo. Número de testes: 513 em 20 arquivos. Ações novas `simular_pagamento_direto` e `convite`; módulos novos `src/core/parceiros.ts` e `src/core/baixa.ts`.
- Slide 6 (hipótese, métrica, aprendizados): hipóteses a medir (não validadas): a base de parceiros cobre a maior parte da dívida aberta da PME (medir a fatia e definir o critério para migrar o caso para "fora"); devedora aceita convite ligado por padrão; baixa só com valor exato basta. Métrica acionável: fatia do valor das dívidas que estão no grupo parceiro, e número de devedoras que querem negociar por empresa fora da base.
- Slide 7 (escala e riscos): consentimento e termos de uso para usar dado da devedora no convite (ajuste dos termos, decisão 16:52); mínimo de devedoras por empresa antes de qualquer relatório de lead; taxa por acordo nunca altera a ordem do plano (e a frase de transparência que a dona lê); baixa pelo extrato é sinal, não prova.
- Slide 8 (próximos passos): fila do credor com prazo e recusa automática (desenho, não construído); extrato real via Open Finance; confirmação com um toque para pagamento de valor diferente.
- Documento de produto e visão de escala: uma frase sobre os dois caminhos de dívida e uma sobre o convite sem citar o nome da dona. Registro de IA: nada novo (tudo isso é código, não modelo).
- Roteiro da demo (ensaiar com cronômetro): conectar; e-mail; caderno; boleto; "Está completo"; mostrar os dois grupos; objetivo; plano com "Você paga direto"; desligar o convite do Gás Nova Chama; "Simular: já paguei" no Seu Aldo; abrir "Simular outro lado" e mostrar o contador na aba Serasa; mandar as propostas.

## Ajustes de 15/12 às 18:44 (parcelas, animação, ações pelo chat, desempate): vale para slides 4, 5, 6, 7, documento de produto, roteiro da demo e registro de IA

- Slide 4 (a solução) e demo: a dona marca quais contas da leitura entram e corrige qualquer campo; na proposta escolhe entrada e número de parcelas (2x a 6x ou digita até 24), vê a recomendação do agente com o motivo, e ao mudar uma dívida as seguintes são refeitas na hora ("refeita pela sua mudança"). Pelo chat ela diz o que quer ("manda as propostas, mas o banco em 10x") e o agente interpreta; o que envia ou paga pede um clique de confirmação. A animação do Lume trabalhando mostra as etapas reais.
- Slide 5 (como foi construído): o modelo interpreta e o código executa (ferramenta `executar_acao`, 19 intenções, validação por nome de credor); o código refaz a cadeia de parcelas e o servidor recalcula sozinho. Invariante do parceiro corrigido: a regra base da ordem não lê a marca de parceiro; só há um desempate depois, transparente, quando duas dívidas ficam quase iguais. Número de testes: 549 em 23 arquivos.
- Slide 6 (hipótese, métrica, aprendizados): hipóteses a medir: a recomendação de parcelas (menor número que cabe) é a que a devedora escolhe; o desempate pelo parceiro (0,5 p.p., 10%) muda a ordem em poucos casos; o modelo gratuito acerta a intenção em frases soltas (medir taxa de pedido corretamente interpretado e taxa de confirmação). Aprendizado: ação que envia ou paga não pode rodar só pelo que o modelo entendeu.
- Slide 7 (escala e riscos): risco de interpretação errada no chat mitigado por confirmação; cota grátis dos modelos pesa porque o chat usa o Maestro a cada pedido.
- Documento de produto e registro de IA: acrescentar que o Maestro interpreta pedidos em texto livre e o código executa; as ações com efeito fora (enviar, pagar) exigem confirmação humana. Visão de escala: nada novo.
- Roteiro da demo (ensaiar com cronômetro): depois do plano, mudar a entrada do Banco e mostrar a Enel/seguinte refeita; escrever "manda as propostas, mas o banco em 10x" e confirmar no botão. Se o modelo gratuito errar a intenção ao vivo, usar o botão do cartão (o caminho continua igual).

## Ajustes de 15/12 às 20:25 (passo a passo, textos em blocos, pós-envio): vale para slides 4, 5, 6, documento de produto, roteiro da demo e registro de IA

- Slide 4 (a solução) e prints: o passo a passo do agente (linha do tempo com checks) substitui o orbe; refazer o print do "trabalhando" só na versão final. Os textos do Open Finance, do levantamento e do objetivo agora vêm em blocos curtos com bullets (refazer prints). Os saldos de exemplo mudaram (R$ 6.310 em conta, caixa livre R$ 3.750, limite R$ 3.000, dívida R$ 5.200).
- Slide 5 (como foi construído): o ritmo de 2 s por etapa mostra o que o agente faz de verdade (cada etapa vem de um evento do servidor).
- Slide 6 (hipótese, métrica, aprendizados): hipótese nova a medir: quantas pessoas, depois de enviar, perguntam se alguém respondeu e quantas fecham o acordo (funil: enviou, viu respostas, fechou, pagou pela conta Serasa). Aprendizado: o resultado do credor é assíncrono e a jornada precisa dizer isso.
- Documento de produto: acrescentar o pós-envio (3 passos que mudam com o momento: ver respostas, mudar proposta, o que está comprometido; depois fechar e pagar). Quem está fora da Serasa não recebe proposta e continua visível como "você paga direto".
- Roteiro da demo: enviar, mostrar "Aguardando resposta", tocar em "Ver se alguém respondeu", mostrar o comprometido, fechar e passar pela ida à conta digital Serasa (simulada). Ensaiar com cronômetro: o envio leva uns 10 s por causa dos passos.

## Ajustes de 15/12 às 20:31 (passo a passo contextual, singular, Ver acordos e cancelar, mês que recomeça): vale para slides 4, 5, 6, 7, documento de produto, roteiro da demo e registro de IA

- Slide 4 (a solução) e prints: o passo a passo agora mostra o dado de cada ação ("Conferindo o limite: pior mês R$ 3.000,00 de R$ 3.000,00", "Enviando a proposta a Enel (simulado): R$ 1.200,00 à vista"); não há mais o "..." antes das respostas. Refazer os prints só na versão final. Depois do envio os passos são: ver se alguém respondeu, ver acordos, o que está comprometido.
- Slide 5 (como foi construído): o texto de cada etapa vem do evento real do servidor, montado por código, sem gastar o modelo.
- Slide 6 (hipótese, métrica, aprendizados): acrescentar ao funil o cancelamento (enviou, viu respostas, cancelou, fechou, pagou) como sinal de que a proposta não servia; medir quantos cancelam depois de ver as respostas.
- Slide 7 (escala e riscos): cancelar tem efeito no credor, então em produção precisa de cancelamento idempotente na fila do parceiro e de aviso ao credor; hoje é simulado.
- Documento de produto: trocar "mudar proposta" por "ver acordos e cancelar um ou mais, com aviso ao credor"; "Avançar o mês" recomeça o processo (reconecta, refaz o caixa, mostra o que vence e reabre o levantamento) sem apagar a conversa; "limpar o chat" zera tudo.
- Roteiro da demo: depois de enviar, tocar em "Ver acordos", marcar uma proposta, cancelar e mostrar o aviso ao credor e o limite devolvido; depois seguir com a outra, fechar, pagar e avançar o mês para mostrar o recomeço.

## Ajustes de 15/12 às 20:50 (nome Meza, saldo fora, objetivo renomeado, plano de aviso ao devedor): vale para todos os slides, documento de produto, roteiro da demo e registro de IA

- Todos os slides, o documento de produto e o roteiro: o agente se chama **Meza** (não "Lume"). A linha "o agente tem nome (Lume)" do bloco de 14:17 fica substituída. Razão do nome para o pitch: a mesa de negociação, o intermédio entre a devedora e o credor.
- Slide 4 (a solução) e prints: o texto de conexão não mostra mais o saldo das contas; o objetivo se chama "Evitar cortes primeiro"; em "Fora da Serasa" a frase "Não mando proposta a esses credores" vem em destaque. Refazer prints só na versão final.
- Slides 7 e 8 (escala e riscos, próximos passos) e visão de escala: acrescentar o aviso à devedora por e-mail e push quando o credor responde (aceita, contraproposta ou recusa), com link que abre o chat já mostrando as respostas. É plano de produção, não está na POC. Detalhe em `docs/SPEC.md`, seção 17, item 11. Cuidado para dizer "desenho", não "feito".
- Documento de produto: no pós-envio, dizer que na POC a devedora pergunta se alguém respondeu e que no produto ela é avisada.

## Ajustes de 15/12 às 21:25 (pagar fora da Serasa: boleto, Pix e "Já paguei")

- Slide 4 (a solução) e roteiro da demo: a dona pergunta no chat "como pago o gás?" (o botão "Pagar fora da Serasa" saiu de todos os passos em 16/12, 13:44) e vê o boleto de exemplo (baixa um PDF) e o Pix (chave e copia e cola). Ela diz "Já paguei" e o agente confere o extrato e dá baixa, com os passos à vista (abrindo o extrato, vendo o Pix, dando baixa). Refazer prints só na versão final.
- Documento de produto e registro de IA: o boleto e o Pix são de exemplo, sem rede; o agente não paga nada. Em produção o boleto vem do credor (ou do DDA) e o Pix, do cadastro do credor; a baixa viria do Open Finance, como já está desenhado.
- Visão de escala: a conferência por extrato é sinal, não prova (SPEC, seção 13). Dizer isso no slide 7 se houver pergunta.

## Aplicado em 15/12 às 21:47 (o dono declarou a POC fechada e pediu a atualização)

- Slides publicados no deck: capa (subtítulo Meza e nota das personas), slide 2 (referência ao apêndice), 4 (solução com 4 telas, QR e 5 passos), 5 (como foi construído, com arquitetura, o que a IA fez e o que o dono fez, onde o dono corrigiu a IA), 6 (hipótese, métrica e o que não funcionou), 7 (limites da IA, segurança e erros, o que muda em produção, riscos), 8 (próximos passos, com proposta de 4 semanas) e apêndice A1 (escolha da solução e 3 personas).
- Removido ao reescrever (também em `docs/DECISOES.md`, 21:47): barras de notas e "Já existe / Novo" do slide 4 (agora no A1); quatro princípios do slide 5 (condensados no 7); "Só a Serasa tem estas respostas" e a tabela de riscos do slide 7 (ficam nas notas do orador); blocos de rascunho.
- Documentos: produto (2 páginas), escala (1 página) e registro de IA atualizados. README reescrito.
- Falta, do lado do dono: testar o app no ar, dizer se publica `jornada-15dez` na `main`, rodar os evals 4, 5 e 6, exportar os slides em PDF e enviar o e-mail.

## Antes de entregar (lembrete)

- Rodar os evals 4, 5 e 6 uma vez, no fim, na produção, e colar só o JSON. Atualizar `docs/EVALS.md` com o resultado.
- Conferir que o repositório está público e o que fica visível.
- Confirmar o edital da PGFN na página oficial.
- Exportar os slides em PDF e preparar o rascunho do e-mail no Gmail (o dono envia).
- Depois da entrega, trocar `ADMIN_TOKEN` e as chaves do Gemini e do Groq (só com aprovação explícita do dono).

## Aplicado em 15/12 às 22:39 (taxa de mercado só para banco, BrasilAPI na entrada manual, alerta)

- README: tabela por persona (Dona Maria R$ 308,00 contra R$ 176,00), regra de taxa sem informação, uso das duas APIs reais, tabela de erros, 585 testes.
- Para atualizar nos slides e documentos (feito nesta data, ver `docs/DECISOES.md` 22:39): slide 5 (Banco Central compara a taxa do banco com a média; BrasilAPI preenche a conta lançada na mão), apêndice A1 (T3 da Dona Maria), documento de produto (seção 7), visão de escala e registro de IA (nova correção do dono: taxa de mercado não se aplica a fiado).
- Decidido em 16/12, 13:44: o botão "Pagar fora da Serasa" saiu de todos os passos (ver `docs/DECISOES.md`).
