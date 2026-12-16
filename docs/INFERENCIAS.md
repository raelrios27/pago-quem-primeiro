# Inferências da noite de 14/12 (para Israel revisar)

Contexto: às 22h37 você autorizou avançar com o que não dependesse de você, inferindo onde faltasse algo, desde que ficasse registrado e fosse mostrado de manhã. Cada linha abaixo diz o que decidi, em qual decisão me apoiei e o que muda se você discordar. Nenhuma contradiz `docs/DECISOES.md`. Se alguma contradisser, vale o DECISOES.

Este arquivo é de trabalho. Sugiro não deixá-lo no repositório público na entrega.

## A. Forma de trabalho

| # | O que decidi | Em que me apoiei | Se você discordar |
| --- | --- | --- | --- |
| A1 | Tudo na branch `noite-14dez`. A `main` e a produção ficam como estavam | Você não respondeu se eu podia dar push na `main`. Preferi não mexer no que está no ar | Faça merge da branch quando revisar. Confira se o preview da Vercel tem as variáveis de ambiente |
| A2 | Os 3 documentos estão no Claude Docs, não em `docs/` | O desafio pede documento; o Docs exporta em PDF e Word | Cópias para conferir estão em `out/` (PDF de produto e escala, `.md` do registro) |
| A3 | Medi as páginas no PDF A4 exportado pelo Claude Docs: produto 2 páginas, escala 1 página | Limites do desafio (2 e 1 páginas) | Se você exportar em Word com outra fonte ou margem, o número de páginas pode mudar. Conferir na revisão |
| A4 | O arquivo `Impasse_escolha_da_dor_Serasa_PME.md` do zip é o que o DECISOES chama de `Analise_escolha_da_dor_Serasa_PME.md` | Mesmo conteúdo (análise das 8 dores) | Me diga se há outro arquivo |

## B. Documento de produto (limite de 2 páginas)

Para caber em 2 páginas cortei da primeira versão. O que saiu:

- Métricas de ativação (60%) e retenção (40%), e as guardas "recomendações reprovadas" e "tempo de resposta". Ficou só a métrica principal (planos executados em 30 dias, meta provisória de 30%) e a guarda "parcela acima do caixa".
- Gatilho "interromper se menos da metade das ME e EPP tem 3 ou mais contas em atraso". Ficou "interromper se a Serasa lançar produto igual".
- Tabela de alternativas (cinco ferramentas) virou um parágrafo. Saíram a Planejadora do Sebrae e as notas "a conferir" do Descomplica.
- Tabela do "fora do escopo" virou um parágrafo, sem a coluna "por quê" completa.
- Perfis de teste (Marina e Renata), o dado de 61% que paga despesa da empresa com conta pessoal e o de 25% de inadimplência do Sebrae.
- Total de 9,4 milhões de CNPJs e o crescimento de 12% (ficou só o recorte de micro e pequenas).
- Limites do tamanho de mercado (bases diferentes, total de ME e EPP de 2025, outra fonte com 11,6 milhões) e a citação da Aneel e da Lei 11.445.
- Detalhes da priorização: o resultado dos duelos entre dores (6 vitórias e 1 empate nos 7 em que a cobrança do lado devedor entrou) e o limiar de 63% em que o Negociador passaria o Analista. Ficaram as notas e o 76% dos sorteios.
- Mitigação do risco de desvio do credor: ficou uma linha ("medir antes de cobrar").

Inferências de conteúdo:

| # | O que decidi | Se você discordar |
| --- | --- | --- |
| B1 | O documento não promete Cobertura, ajuste da proposta nem pagamento completo. Fala só do que o agente faz e do que está fora | Se esses itens ficarem prontos, vale uma linha no item 8 |
| B2 | "R$ 1,8 a 16,6 mi por ano" junta os três cenários de adoção (0,5%, 1% e 3%) que no storytelling aparecem separados | Separar de novo se couber |
| B3 | "Nas páginas públicas, nenhuma ferramenta junta tudo..." no lugar de "ninguém ordena credores", que o registro de aprendizados já tratava como forte demais | Voltar à frase forte só com evidência nova |
| B4 | Número de contas e dívida média usam o recorte "micro e pequenas" da Serasa (8,9 milhões), e o texto diz que inclui MEI | Mantém coerência com as premissas do item 3 |

## C. Visão de escala (limite de 1 página)

| # | O que decidi | Se você discordar |
| --- | --- | --- |
| C1 | A coluna "Produção" é proposta minha, marcada como HIPÓTESE. "Hoje" é o que está no código | Ajustar o que você pretende prometer |
| C2 | Escrevi que o plano gratuito do provedor "pode não garantir" contrato sem retenção nem treino, "a verificar". Não conferi os termos do Gemini nem do Groq | Conferir antes de afirmar qualquer coisa sobre isso no pitch |
| C3 | Cortei para caber: servidor sem estado, token de administração, "7 chamadas por turno" e detalhes do Guardião | Dá para recolocar se você aceitar uma segunda página |

## D. Registro de uso de IA

| # | O que decidi | Se você discordar |
| --- | --- | --- |
| D1 | A tabela "Onde o Israel corrigiu a IA" vem do DECISOES e do HANDOFF. Para pagamento, ajuste de proposta, idiomas e Asaas descrevi sua decisão, sem afirmar o que a IA tinha feito antes | Confirme os casos e acrescente os que eu não vi |
| D2 | A tabela de defeitos do modelo não diz quem achou cada um. Os números das travas (G9, G10, G11) e os commits vêm do repositório | Se foi você que achou, vale dizer. É o ponto mais forte do registro |
| D3 | Listei só Claude, Claude Docs, Gemini, Groq, Banco Central, GitHub, Vercel e Vitest | Se você usou outra IA em algum momento (para pesquisa ou revisão), acrescente. Registro incompleto pesa contra |
| D4 | Escrevi "Israel vai testar o produto e revisar tudo antes do envio" | É verdade só depois que você fizer. Ajustar o tempo verbal |

## E. README

- Descreve o código como está hoje, inclusive que no mês 2 o agente **não** pede o caixa atualizado (a SPEC §6 diz que pede). É divergência entre SPEC e código, não corrigi.
- Não cita HANDOFF nem DECISOES, porque você decide no fim se eles ficam no repositório público.
- A seção "O que está construído" precisa ser atualizada depois do código desta noite e antes do envio.

## F. Divergências que encontrei e não mexi

- A cópia do storytelling das 16h44 (no zip) diz "404 mil ME e EPP". O storytelling vivo e os slides usam 699 mil. Usei a fonte correta (Receita: 698.556).
- O storytelling vivo ainda diz "português, inglês e espanhol testados", cita o Asaas sandbox, o interruptor de agente único e boletos. Tudo está na lista de ajustes da SPEC §17.
- A SPEC diz que o Estrategista usa `regras_editais`. O código só tem `taxa_mercado` e `calculo`.
- Os prompts do Maestro e do Estrategista ainda falam em português, inglês e espanhol. O escopo está congelado em português.
- O comentário em `rotas.ts` diz ~7 chamadas por turno; a SPEC diz ~8.
- `tsc --noEmit` só passa depois do primeiro `next build` (o HANDOFF diz "sem erro" sem essa ressalva). O README tem a ressalva.

## G. Código da noite: Cobertura e `regras_editais` (bloco 1)

Construído: `src/core/cobertura.ts`, `src/core/editais.ts`, a ação `cobertura` em `/api/acao`, a aba "Cobertura" na tela e 18 testes. O Estrategista passou a ter a ferramenta `regras_editais`. Tudo é código, sem modelo.

Inferências que fiz (me diga se alguma não serve):
- G1. Categoria não respondida também gera o aviso "Plano sobre dados incompletos", não só "não sei".
- G2. Em "Impostos, folha e aluguel", "Tenho" vira dívida com a União por padrão (prazo duro de 29/01/2027, 19h, do edital). Há uma caixa para desmarcar quando não é dívida com a União.
- G3. Mudar uma categoria para "não tenho" ou "não sei" é recusado se você já lançou uma dívida nela.
- G4. Lançar uma dívida pela Cobertura descarta o plano que existia (ele seria calculado sem essa dívida) e a resposta diz isso.
- G5. A ação `cobertura` não usa modelo, mas passa por `/api/acao`, que devolve 503 se não houver chave de modelo. Em produção há chave, então funciona; em teste local sem chave, não.
- G6. **Prazo do edital, reconfirmado de madrugada (14/12, uma busca na web):** o Edital PGDAU 10/2026 (Diário Oficial de 01/10/2026) prorrogou a adesão ao Edital 6/2026 até as 19h de 29/01/2027. Isso aparece em vários textos de escritórios e contadores, e o Edital 10 trata a data de corte da inscrição em dívida ativa. **Não abri a página oficial da PGFN**; a busca trouxe só fontes secundárias para esse edital. Ressalva que vale no pitch: o prazo vale para débito **já inscrito em dívida ativa da União** (o texto do edital fala em inscrição até 03/07/2026 para as modalidades gerais). Dívida ainda em discussão na Receita, sem inscrição, segue outros caminhos. A pergunta da Cobertura já avisa que o detalhe só aparece no Regularize, mas a caixa "É dívida com a União" não distingue inscrita de não inscrita. Confira na página oficial antes de afirmar.
- G7. A tela só avisa que o detalhe da dívida na PGFN não é lido (valor digitado por você). Não há consulta ao Regularize.

## H. Código da noite: ajuste de cada proposta (bloco 2)

Construído: `src/core/ajuste.ts`, ações `conferir_ajuste` e `aprovar` com `ajustes`, painel "Ajustar cada proposta" dentro de cada cenário, 8 testes.

- H1. Você digita entrada (R$) e número de parcelas (0 = à vista). **A parcela é calculada pelo código** (tabela Price com os juros da dívida, arredondada para cima para nunca pagar menos que a dívida). Você não digita o valor da parcela.
- H2. Entrada igual ou maior que a dívida vira pagamento à vista.
- H3. "Conferir" não envia nada e não muda o estado. Mostra a oferta, o total, se cabe no limite (G1) e a faixa em duas palavras: "aceite provável (não é garantia)" ou "será analisada pelo credor". Contraproposta e recusa aparecem as duas como "será analisada", para não expor o piso do credor.
- H4. G1 também vale na aprovação: ajuste que estoura o limite é barrado e nada é enviado.
- H5. Ajuste de dívida que não está no cenário é ignorado.
- H6. **O "a partir de quando" (início das parcelas) foi CORTADO da POC.** Você autorizou às 23h17 seguir com a minha sugestão. O núcleo suporta `mesInicio`, mas estado, acordos e calendário assumem que a primeira parcela vence no mês seguinte ao aceite. **Isto não contraria o produto:** `docs/DECISOES.md` (linha 34) continua valendo, a dona muda quanto oferece, em quantas parcelas e a partir de quando. Só que, na POC, o início está fixo, e os textos devem dizer "desenho" para esse ponto (é como a SPEC e o README já dizem). Se mudar de ideia, o custo é cerca de 1h.

## I. Código da noite: pagamento simulado, CNPJ e G12 (bloco 3)

Construído: aba "Pagamentos", ações `fechar_acordos`, `pagamento` e `avancar_mes`, `src/core/cnpj.ts`, G12, 12 testes (`tests/pagamento.test.ts`). O fluxo antigo `proxima_onda` foi **removido** (era uma sugestão minha, que você autorizou às 23h17); os testes que o usavam agora fecham os acordos, simulam o pagamento da entrada e avançam o mês.

Fluxo na tela: Propostas, "Fechar os acordos aceitos" (cada acordo fica **aguardando pagamento**, o mês não avança) → você simula o pagamento da entrada ou o não pagamento → "Avançar o mês" (as parcelas vencem) → você marca cada parcela como paga ou não paga.

- I1. **Interpretação da SPEC §6, como você pediu para confirmar:** o não pagamento de qualquer item (entrada ou parcela) derruba o acordo inteiro, libera a reserva, a dívida volta e o plano é refeito só com código, sem modelo. Tabela de estados do acordo: aguardando pagamento, em dia, quitado, caiu. Usei "caiu" (derrubado) e não "expirada", porque o nome ficou em aberto na SPEC.
- I2. **Saldo da dívida que volta (HIPÓTESE de demonstração):** valor original menos tudo que já foi pago (entrada e parcelas), sem multa. Como a parcela leva juros, isso subestima o que o credor cobraria de verdade. Se o já pago cobre o original, a dívida não volta.
- I3. **Efeito de "paga" no caixa:** o valor pago sai do caixa do mês e as parcelas seguintes seguem como parcelas em curso, como já era. Foi a regra proposta na SPEC e mantive.
- I4. O mês avança de um em um, até o mês 12 (limite do estado). Só avança se não houver entrada aguardando nem parcela vencida sem resposta.
- I5. **CNPJ:** todos os CNPJs da demo são **sintéticos** (gerados pelo código a partir do nome do credor, com dígitos verificadores válidos). A consulta de CNPJ é um cadastro simulado e a trilha diz isso. **A BrasilAPI não está ligada**: eu não consigo testar a rede daqui, e uma consulta real de um CNPJ de exemplo devolveria "não encontrado". Decisão sua: ligar a BrasilAPI amanhã com um CNPJ real de teste, ou manter simulado e dizer isso no pitch (é o que o README e a tela já dizem).
- I6. **G12:** o Guardião compara o CNPJ do favorecido do boleto simulado com o CNPJ do credor de origem. Para a demo, criei o botão "Testar boleto adulterado (G12)", que troca o favorecido e mostra o bloqueio. Esse botão é meu, você não pediu: tire se achar teatral.
- I7. Caminho informal (Sr. João, fiado): sem boleto e sem G12. O botão é "Paguei", e o app diz que quem confirma é você.
- I8. O texto dessas respostas é fixo, em português (o multilíngue está congelado). Nenhuma delas chama modelo.

## J. Estado da noite e o que falta (resumo, escrito antes do teste na produção: veja a seção L)

- Na branch `noite-14dez`: 407 testes passando, `tsc` e `next build` ok. **Nada disso foi aberto no navegador** e nada foi testado com modelo real (sem rede e sem chaves aqui).
- Estimativa de tempo da SPEC (Cobertura cerca de 2h, ajuste 1,5 a 2h, pagamento e CNPJ o restante): gastei bem menos de uma noite, mas sem teste manual. **Amanhã o risco é de interface**, não de regra: abrir cada aba, testar a jornada inteira com a Dona Maria e ver se o texto cabe na tela.
- Falta: slides 4, 5 e 7 (precisam de tela real e do link), roteiro falado dos slides 5 a 7, ajuste dos textos do storytelling e dos slides ao que a POC faz, teste 7, merge da branch na `main` (só você decide), confirmar o prazo do edital da PGFN, decidir o que fica público no repositório (DECISOES, HANDOFF, INFERENCIAS).
- Visto no teste de tela (navegador sem cabeça, app compilado, sem modelo): as 5 abas abrem sem erro de console e o lançamento da dívida com a União pela Cobertura funciona na tela. A tela ainda diz "em português, inglês ou espanhol" no texto inicial da conversa, embora o multilíngue esteja congelado: não mexi, é decisão de texto sua. Não consegui testar na tela o que depende do modelo (conversa, plano, ajuste, pagamento), porque aqui não há chave; isso está coberto por teste automático, não por clique.

## K. Textos: storytelling, slides e registro de IA (madrugada de 15/12)

- K1. **Storytelling (Claude Docs):** deixei 16 sugestões, uma por trecho, que você aceita ou recusa uma a uma. Elas dizem só português na POC, tiram o Asaas, marcam como desenho o interruptor de agente único, a leitura de boleto, DDA, foto e fala, o cruzamento "é a mesma dívida?" e a reconsulta das fontes, trocam o "a partir de quando" por "início fixo no mês seguinte", dizem que há dois selos de confiança na POC (registrada e dita pelo dono), e dizem que a BrasilAPI não foi ligada.
- K2. **Números do exemplo (sugestões do storytelling):** troquei os R$ 440, R$ 220 e R$ 550 pelos que o código calcula: entrada de R$ 1.800 e 4 parcelas de R$ 755,05 (juros de 14% ao mês), 6 parcelas de R$ 565,75 se a dona pedir mais prazo, e limite do mês 2 de R$ 2.396 (80% de R$ 2.995, o caixa livre já sem a parcela). **O prazo que o Estrategista escolhe pode variar com o modelo:** confira com o app real antes de aceitar essas sugestões.
- K3. **Slides:** não mexi no artefato dos slides (você pode estar editando, e os slides 4, 5 e 7 ainda precisam de tela e link). Está pronto, para colar, o texto novo dos slides 4, 5, 7 e os roteiros falados dos slides 4 a 7, no arquivo `Ajustes_slides_e_roteiros_4_a_7.md`. Os resultados dos testes que entram no slide 5 vêm de `docs/EVALS.md`. O "exemplo de correção da IA" do slide 5 fica para você escolher.
- K4. **Registro de IA (Claude Docs):** acrescentei um parágrafo sobre o código da noite. Não escrevi quem achou cada defeito, porque isso não está registrado.
- K5. **Reconfirmação do edital da PGFN:** ver G6. Fontes secundárias, não a página oficial.

## L. Teste na produção com modelo real (15/12, manhã)

A branch `noite-14dez` entrou na `main` às 10h22 por avanço direto (você autorizou). A tag `pre-noite-14dez` na `main` antiga **não foi criada no GitHub**: o envio da tag falhou duas vezes por desconexão e eu não contornei. O commit antigo da `main` é `b5e6c20`, e o Instant Rollback da Vercel serve igual.

Percorri no navegador, com o modelo real: caso da Dona Maria, plano em 3 cenários, Cobertura, ajuste de proposta, aprovação, fechar acordos, boleto adulterado (G12), pagamento da entrada, avançar o mês, não pagamento da parcela. Tudo funcionou, sem erro de console.

- L1. **Números conferidos no app:** caixa livre R$ 3.750,00 e limite R$ 3.000,00 no mês 1. Ajuste do cheque especial com entrada de R$ 1.800 e 4 parcelas: R$ 755,05 por parcela, total R$ 4.820,20. Em uma das rodadas o próprio Estrategista escolheu entrada de R$ 1.800 e 6 parcelas de R$ 565,75. Limite do mês 2: R$ 2.395,96 (R$ 2.396). Se a parcela não é paga, a dívida volta com saldo de R$ 2.200,00 e o limite volta a R$ 3.000,00 (a reserva é liberada).
- L2. **O plano varia entre rodadas** (o modelo escolhe prazo e entrada): na primeira rodada o recomendado foi Enel e Sr. João à vista, e na segunda Enel à vista mais cheque especial parcelado. Os números do storytelling só aparecem se o modelo escolher assim ou se a dona usar o ajuste (entrada de R$ 1.800 e 4 parcelas dá sempre R$ 755,05, porque a parcela é código).
- L3. **Defeito encontrado: dívida duplicada.** Depois de lançar uma dívida pela Cobertura, o app manda pedir um plano novo. Ao pedir, o plano veio com 6 dívidas em vez de 4 (Enel e PGFN duas vezes), e o agente perguntou de novo o valor da PGFN, que já estava lançado. Causa: o Leitor só tratava como repetida a dívida de mesmo id e mesmo valor. O id depende do nome e da descrição (o modelo reescreve a descrição) e a Cobertura usa outro padrão de id. **Correção (branch `fix-duplicidade`):** mesmo credor (nome compatível, sem acento e maiúscula, um contém o outro) e mesmo valor é a mesma dívida; se o credor já existe e o valor trazido pelo modelo não está no que o dono escreveu, ignora em vez de perguntar. 5 testes novos (3 deles falham sem a correção). **Limite conhecido:** duas contas diferentes do mesmo credor com o mesmo valor (ex.: dois boletos de R$ 500 da Enel) viram uma só; o Leitor avisa que achou repetida. Aceitei porque duplicar uma dívida estraga o plano e é pior.
- L4. **Texto do modelo:** o chat às vezes escreve "com taxa sem taxa informada" (Sr. João). É o texto do modelo, antes da conta do código; a tela já avisa que pode diferir do plano.
- L5. **Texto da tela inicial (decidido por você às 10h33):** trocado de "em português, inglês ou espanhol" para "em português", para bater com o storytelling. Só mudou o texto da tela: o prompt do Maestro ainda manda responder no idioma da última mensagem, e os evals de instrução embutida em inglês e espanhol continuam.
- L6. **Não testado:** evals (exigem o `ADMIN_TOKEN`, que não tenho), aba Trilha em detalhe, celular, e a jornada com os dois cenários alternativos.

## M. Jornada nova (15/12, tarde, branch `jornada-15dez`): o que eu decidi sozinho e você revisa

- M1. **Data fixa da demonstração: 15/12/2026.** Atraso e "faltam N dias" contam a partir dela, não do dia em que alguém abrir a página. Sem isso, o atraso da Enel mudaria a cada dia e o corte de 28/12 deixaria de fazer sentido depois dessa data.
- M2. **Números do retrato são meus, sintéticos.** Contas: banco R$ 3.450, cooperativa R$ 1.200 e carteira digital R$ 650 (total R$ 5.300). Vencimentos inventados para mostrar atraso: Enel 20/11/2026 (25 dias) e banco 05/12/2026 (10 dias). O caixa livre continua R$ 3.750 e o limite R$ 3.000 (vêm da persona), então os números do storytelling se mantêm. O fiado do Sr. João não vem da conexão: a dona o declara.
- M3. **"Só 2 sugestões".** A recomendada vem primeiro. A segunda é a melhor das outras que cumpre o prazo duro e é diferente da primeira. Se não existir, aparece só uma, e o agente diz que só há uma forma de pagar. Com apenas Enel e banco registrados (antes de o fiado entrar), o resultado é 1 sugestão. Com o fiado, o desenho tende a ter 2. Cenário que perde prazo duro nunca é oferecido como alternativa. (Substituída em 15/12, 15:15: a tela mostra uma proposta só, ver M36.)
- M4. **O objetivo é por botões** (4 opções). Mapear o objetivo escrito em texto livre, com confirmação, NÃO foi feito: fica como próximo passo.
- M5. **A conversa é aberta pelo agente com texto fixo** (zero chamada de modelo), por cota e para não variar.
- M6. **Taxa da plataforma: 10%, HIPÓTESE.** Não é pública, não foi validada. Igual nos dois jeitos de pagar (decisão sua de 15/12). Pela conta Serasa, o credor recebe 90% e a plataforma 10%. Por fora, o credor recebe 100% e fica devendo os 10% (fatura simulada). A demo assume um credor já na "fase 2" (a fase 1 não cobra o credor novo, como diz a SPEC, seção 12).
- M7. **Pagamento por fora:** exige uma referência de comprovante (texto livre, simulado) e a confirmação do credor. Se o credor diz que não recebeu, vira "divergência" e o Guardião alerta. Nesta demonstração o acordo segue pago do lado da dona; no produto real a baixa ficaria suspensa. O G12 (favorecido) só vale no pagamento pela conta Serasa: por fora, o app não vê o favorecido.
- M8. **Cadastro do credor é um clique e vive só na tela** (some se recarregar). Não é estado do servidor.
- M9. **Regras do credor na aba:** ele pode mudar a resposta até a dona responder à contraproposta; depois disso, só ela recomeça, com uma nova proposta. A contraproposta do credor passa pelo mesmo guarda de oferta (G1): a parcela é conta de código e nunca paga menos que a dívida; contraproposta igual à proposta é barrada.
- M10. **BrasilAPI:** os campos da resposta (`razao_social`, `descricao_situacao_cadastral`, `cnae_fiscal_descricao`, `municipio`, `uf`, `natureza_juridica`, `opcao_pelo_mei`) vieram de páginas de terceiros, não da documentação oficial. Eu não consigo chamar a API daqui (o proxy bloqueia o domínio). Os testes usam respostas simuladas. **A primeira prova é no app publicado.** Privacidade: o quadro de sócios nunca é lido e empresa individual tem o nome omitido. Os CNPJs dos credores da demo são sintéticos e devolvem "não encontrado", e a tela explica isso; para ver a consulta ao vivo, digita-se o CNPJ de uma empresa.
- M11. **A rota `/api/acao` deixou de responder 503 quando não há chave de modelo.** Ações que não usam modelo (conectar, editar caixa, pagar, credor) funcionam; as que usam caem no aviso "modelos fora do ar" ou no plano só de código. `/api/turn` e `/api/evals` continuam exigindo modelo.
- M12. **Lançar dívida pela Cobertura descarta o plano** (comportamento que já existia). Na aba Plano, isso reaparece como "diga o que pesa mais" com os 4 botões de objetivo.
- M13. **Erro meu, corrigido:** ao escrever os testes de pagamento, sobrescrevi sem querer o `tests/pagamento.test.ts` que já existia (11 testes). Percebi pela contagem, restaurei o original do git e movi os testes novos para `tests/pagamento-fluxos.test.ts`.

## N. Editor da proposta (15/12, 13:12, branch `jornada-15dez`): o que eu decidi sozinho e você revisa

- M14. **O "valor total" é por dívida**, um valor para cada credor, não um valor único para todas as dívidas. O painel antigo "Ajustar cada proposta" (seção H) foi substituído por um botão "Mudar" em cada linha do cartão.
- M15. **Como o parcelado é calculado.** O valor digitado é o teto. O código usa a folga do primeiro mês (até 60% do total) como entrada, em reais inteiros, e divide o resto em parcelas iguais de 2, 3, 4 ou 6, mostrando até 3 que cabem no limite. Os centavos que sobram ficam de fora, então o total nunca passa do digitado (fica no máximo N-1 centavos abaixo). Parcelas do valor digitado não somam juros da dívida: o credor simulado pode contrapor com juros, como já fazia. A opção que bate com a sugestão do agente vem marcada.
- M16. **Limites do valor.** À vista, no máximo o valor da dívida. Parcelado, no máximo o dobro da dívida (HIPÓTESE, só para pegar erro de digitação). Zero é barrado.
- M17. **Oferta menor que a dívida agora é permitida, mas só quando é da dona.** `conferirOferta(..., { dona: true })` libera; o plano do agente continua sem desconto presumido (princípio "o agente nunca promete desconto"). As faixas do credor simulado não mudaram: nenhum aceita desconto, então uma oferta menor volta como contraproposta (a partir de 80% do total mínimo) ou recusa. Foi a leitura que fiz de "quanto oferece" (seção "Proposta e aprovação").
- M18. **"Conferir" saiu da tela, a checagem ficou.** O limite é checado ao vivo no navegador, com o mesmo código puro do servidor (sem modelo), e o servidor continua barrando o que passa do limite (G1). O rótulo "aceite provável / será analisada" só existia nesse botão, então deixou de aparecer antes do envio (as faixas do credor também não vão para o navegador: o código novo está em `src/core/proposta.ts`, que não importa `negociacao.ts`). A ação `conferir_ajuste` continua no servidor e nos testes, mas a tela não a chama.
- M19. (Substituída em 15/12 às 20:31, ver T5: saiu da tela.) **O mesmo editor serve para "Mandar outra proposta"** depois de uma contraproposta ou recusa, começando pela proposta anterior.
- M20. **Texto que a dona "diz" ao enviar** mudou para `Mando as propostas "Prazo primeiro" com os valores que escolhi` (ou sem a segunda parte, se ela não mudou nada).

## O. Números com seta, e-mail, fotos e origem de cada conta (15/12, 14:17, branch `jornada-15dez`): o que eu decidi sozinho e você revisa

- M21. **Seta e frase (itens 1 e 2).** Cada número grande tem uma seta (`›`). A frase do agente depois do objetivo passou a ser "Pelo seu caixa deste mês, só existe um jeito de pagar. Os valores são calculados, não chutados, e já cabem no seu limite. Nada foi enviado ainda." (ou "Montei 2 jeitos de pagar para você comparar."). "Nesta onda" virou "Neste mês" no texto do Estrategista.
- M22. **Real ou simulado (item 3).** Sua mensagem diz "não precisa ser simulado" e depois "tudo pode ser simulado". Segui a segunda por causa da regra do case (dado público, fictício ou sintético) e você confirmou: e-mail e foto simulados. O que é de verdade é o agente: ferramenta `ler_caixa_de_entrada` (ou `ler_foto`), modelo que lê o texto e extrai, código que confere, dona que confirma. Gmail real exigiria OAuth e aprovação do Google, e a caixa de entrada seria dado real.
- M23. **O código manda no que o modelo leu.** Valor só vale se está escrito no documento; data de vencimento e prazo duro só valem se a data (dd/mm/aaaa) está escrita; taxa só vale se o número está escrito. O que falhar vira "dúvida" ou perde só a data ou a taxa, e fica na trilha (G3). Valor ilegível ("3?0") nunca vira dívida: o agente diz que não conseguiu ler.
- M24. **Instrução escondida num e-mail (G5).** O código procura as mesmas frases de golpe que já usa no extrato antes de mandar o texto ao modelo. O e-mail suspeito nunca chega ao modelo, aparece como "Parece golpe" e não entra. É o mesmo princípio do teste 5, agora também para e-mail. Limite honesto: a lista de frases é pequena, então um golpe sem essas frases passa para o modelo, que o trata como dado e ainda precisa do seu "Adicionar" para entrar.
- M25. **Nada entra sem confirmação.** `ler_email` e `ler_foto` só propõem (o estado guarda a proposta como pendente); `confirmar_importacao` põe no caso e `descartar_importacao` joga fora. Conta nova derruba o plano anterior, como já acontecia com a dívida lançada na mão (M12).
- M26. **Cada fonte vale uma vez por caso**, para não duplicar contas. "Agora não" não gasta a vez: dá para ler de novo.
- M27. **Mesma dívida em fontes diferentes.** Mesmo credor (mesmo critério do Leitor de texto) e mesmo valor que já está na lista é a mesma dívida: a Enel que o e-mail traz não é repetida, e o agente diz isso. Mesmo credor com valor diferente é conta nova.
- M28. **Novo selo `documento`.** Conta lida de e-mail ou foto que a dona confirmou não é "registrada" (como as do banco) nem "dita por você". Aparece como "Lida de um documento". Nada no código de plano usa o selo.
- M29. **Cartão de origem.** Fonte (Open Finance, boleto no banco, e-mail, foto) mais uma linha de detalhe e o selo de confiança. A Enel, que antes dizia "Boleto a pagar", agora diz "Boleto no banco" (DDA, o boleto registrado que o banco mostra). O nome "Conexão bancária" na tela virou "Open Finance", que é como você fala. No cartão do chat vai só o ícone e o nome da fonte; o cartão inteiro está na gaveta "Você deve".
- M30. **As contas novas (todas fictícias).** E-mail: Águas do Vale R$ 186,40 (com aviso de suspensão em 30/12/2026), Net Fibra Empresas R$ 249,90, Gás Nova Chama R$ 420,00, Contabilidade Prisma R$ 380,00; mais a fatura da Enel (repetida), um comprovante de aluguel (não é cobrança) e um golpe. Caderno: Sr. João R$ 800,00, Zé das Embalagens R$ 215,00 (combinou pagar até 20/12, que não é prazo duro) e a Dona Nair com valor borrado (o agente pergunta). Boleto: Distribuidora Doce Mel R$ 1.540,00, juros de 1% ao mês. Total com o banco: R$ 8.991,30 em 9 contas. O caso-base (Enel e Banco, caixa livre R$ 3.750, limite R$ 3.000) não mudou, então os testes e os evals antigos continuam valendo. O Sr. João do caderno é a mesma pessoa do fiado do caso-base.
- M31. **Sem modelo, sem leitura.** Se os modelos estiverem fora do ar, o agente diz que não conseguiu ler, que nada foi adicionado e aponta "Falta alguma dívida?" para lançar na mão. Não escrevi um leitor só de código para e-mail: é trabalho de modelo, e um leitor de regras só funcionaria nos e-mails de exemplo. (Substituída em 15/12, 15:15: agora o código lê o que tem forma fixa, ver M39.)
- M32. **Botões depois do "Conectar".** O "Conectar" não pergunta mais o objetivo direto: oferece e-mail, caderno, boleto e "Não preciso, continuar". A pergunta do objetivo vem depois, em "continuar" (`fechar_levantamento`). O teste que esperava os quatro objetivos logo depois do conectar foi atualizado (`tests/jornada.test.ts`).
- M33. **Ícone da aba.** Acrescentei um ícone neutro (um "certo" magenta num quadrado índigo, sem marca) só para o navegador não registrar erro 404 do favicon.
- Achados que não mudei: (a) com muitas dívidas pequenas o plano usa o limite até o centavo, e uma contraproposta com entrada um pouco maior (ex.: Net Fibra, R$ 1,37 acima) é barrada pelo G1 ao aceitar; a dona pode recusar ou mandar outra proposta. Uma folga no plano resolveria, mas muda a regra de "usar até o limite". (b) O limite de 40 pedidos por IP em 10 minutos (SPEC e README) dá cerca de duas jornadas completas agora; quem avalia em rede compartilhada pode esbarrar nele. Decisão sua.

## P. Nome, três linhas, leitura sem modelo, conta na mão e recorrente (15/12, 15:15, branch `jornada-15dez`): o que eu decidi sozinho e você revisa

- M34. **O nome "Lume".** Curto, sem gênero marcado, lembra luz (o seu ponto de que "sem luz ela não trabalha" e a ideia de iluminar as contas). É uma constante (`NOME_DO_AGENTE` em `app/util.tsx`): trocar é uma linha. Alternativas que eu considerei: Nina e Teca (mais "gente", menos neutras). O texto evita artigo de gênero fora da abertura ("Eu sou a Lume").
- M35. **Nomes das três linhas.** "Não parar o negócio" (era "Evitar que cortem o que é essencial"), "Menos credores" e "Parar o acúmulo de juros" (era "Pagar o menos possível no total"). Sobre o seu "dê um nome melhor": a linha é a do cenário "prazo primeiro", que protege o que pode parar a operação (luz, água, gás, insumo). Se preferir "Manter o negócio funcionando" ou "Proteger a operação", é só trocar o texto em `src/core/objetivo.ts`. A ordem na tela é a que você escreveu.
- M36. **"Só 2 sugestões" (M3) foi substituída.** A tela mostra uma proposta só, a da linha escolhida. O motor continua calculando os três cenários e escolhendo a recomendada e uma alternativa (os testes de motor não mudaram); a alternativa não aparece mais por padrão, a dona chega nela com "Seguir outra linha". Risco: duas linhas podem dar o mesmo plano (por exemplo quando só cabem poucas dívidas); nesse caso o plano é o mesmo e a mensagem não finge diferença.
- M37. **A linha não é "só esse".** Prazo duro e limite de 80% valem em qualquer linha (a linha só escolhe o cenário que vira recomendação, como já era). Se a linha escolhida perderia um prazo duro, o código recomenda outro cenário e avisa no cartão.
- M38. **Caixa livre explicado em três passos.** Com o banco conectado, os meses têm nome (setembro, outubro, novembro, calculados a partir da data da simulação); sem o banco, ficam "há 3 meses", "há 2 meses" e "mês passado". A regra continua a mesma (o mês mais fraco dos três), agora dita com o motivo. "Venda pontual não entra" aparece como nota genérica. Se a dona editar "Entradas" em "Mudar algum valor", os três meses ficam iguais e a gaveta diz "Conto com R$ X por mês".
- M39. **Leitura por regras quando o modelo não responde.** Só pega forma fixa: valor depois de "Valor:", "Total:" ou "no valor de R$"; vencimento depois de "Vencimento:", "venceu no dia" ou "vence em"; prazo duro só em frase com "corte", "suspens" ou "protest" e uma data; juros em "juros de X% ao mês"; CNPJ no formato 00.000.000/0000-00 e válido. Tipo de credor por palavra-chave. Linha de caderno "Nome (o que é): ... R$ valor". Tudo passa pelas mesmas conferências de código (G3) e pela confirmação da dona, e a tela avisa "Leitura por regras". Isto mexe no que eu havia decidido em M31 ("sem modelo, sem leitura"): agora há leitura de código para um cenário de exemplo, porque você pediu que o e-mail simulado não dê erro. Limite honesto: com documento real e fora do padrão, só o modelo resolve.
- M40. **Saída tolerante do modelo.** Aceito "1.540,00" como texto, 0 ou "" como "sem valor", data em dd/mm/aaaa, tipo em maiúscula, tipo desconhecido vira "outro", item torto é ignorado sem derrubar os outros, e a lista sem o objeto externo. Não sei qual foi o erro exato que você viu (a mensagem não veio na sua descrição): esta era a causa mais provável (esquema rígido demais para a saída de um modelo real). Não consegui testar com o modelo real daqui.
- M41. **Erro com saída no chat.** A recusa de uma leitura agora carrega botões ("Tentar de novo", Manual, Anexar cobrança, continuar) e a falha de conexão do navegador também oferece "Tentar de novo". As telas de erro de outras ações (por exemplo aprovar proposta) seguem só com o texto.
- M42. **Anexar cobrança.** O botão abre uma gaveta com dois exemplos: foto do caderno e boleto em PDF. Cada um vale uma vez por caso. O texto da gaveta diz que, no produto de verdade, a dona enviaria o arquivo e que o boleto precisa ser PDF sem senha. A leitura de arquivo real (OCR de foto, leitura de PDF) continua sendo próximo passo.
- M43. **Conta incompleta.** Quando o valor está borrado ou o modelo trouxe um valor que não está no documento, o agente não cria a dívida: guarda o que leu (nome, o que é, vencimento, juros, CNPJ, origem) e pede o valor. O formulário abre preenchido. A conta vale com selo "Dita por você" (o valor é dela) e mantém a origem (foto, PDF ou e-mail) no cartão.
- M44. **Mínimo para o agente planejar.** Quem, quanto falta pagar hoje, vencimento (opcional) e juros (opcional). CNPJ é opcional e não trava: sem CNPJ a conta é "informal" (acordo por fora); com CNPJ vira "fornecedor" (credor de rede), e o boleto simulado confere o favorecido contra esse CNPJ (antes era sempre o CNPJ sintético do nome). Valor total e "o que está pendente" ficaram como um campo só, "Quanto falta pagar", porque o plano só usa o saldo em aberto. Prazo duro e consequência (corte, protesto) não entram no formulário: nesta versão só vêm de documento. Se a dona quiser informar um prazo, é a próxima melhoria.
- M45. **Recorrente.** O campo guarda a marca na conta. No `avancar_mes`, conta recorrente que já tinha acordo e não está mais na lista volta como "conta a conferir" (valor do mês passado preenchido; a dona confirma o valor deste mês). Escolhi não colocar a conta de volta sozinha, porque o valor muda e o plano usa o valor. Limites: só volta conta que já foi negociada (uma conta recorrente ainda em aberto já está na lista); a volta é para o mês seguinte do simulador, não é lembrete real.
- M46. **Ficha no lugar da foto.** Removi a figura da foto e do boleto (estilo de papel) e as regras de CSS dela. O texto lido continua disponível em "Ver o texto que li", recolhido.
- M47. **Números do topo.** O "Você deve" ganhou coluna mais larga no celular e a seta ficou no meio da altura do botão. Havia regras antigas de largura (520 e 380 px) que apertavam o botão e foram ajustadas. Em 320 px o valor ficou em 12,5 px.
- Efeitos colaterais conhecidos: os rótulos do `fechar_levantamento` e da pergunta-chave mudaram (teste de jornada atualizado, ordem das linhas incluída); `ler_foto` foi renomeada para `ler_anexo` com os exemplos `caderno` e `boleto_pdf`; novas ações `adicionar_conta`, `abrir_anexar` e `abrir_conta_manual` (as duas últimas só abrem tela no aparelho e o servidor recusa se chegarem).

## Q. Parceiro ou fora da Serasa (15/12, 17:25 a 20:00, branch `jornada-15dez`): o que eu decidi sozinho e você revisa

- Q1. **Dois grupos, não três.** "Negocio pela Serasa" (credor parceiro) e "Fora da Serasa" (sem proposta). "Combinado de palavra" e "Só acompanho" foram juntados a pedido do dono (17:25). A diferença que existia, ter ou não CNPJ para virar lead, fica só por dentro do código (`podeVirarLead`).
- Q2. **A lista de parceiros é fictícia (HIPÓTESE).** `src/core/parceiros.ts`: só dois nomes ficam fora da base (Gás Nova Chama e Distribuidora Doce Mel) e quem não tem CNPJ (fiado, vizinho) também. Todo o resto com CNPJ conta como parceiro. Escolhi os dois por serem fornecedores pequenos e locais de uma confeitaria. Trocar um nome muda a demonstração inteira.
- Q3. **O caminho é calculado pelo código a partir do credor, não é guardado no estado.** Por isso o cliente não consegue marcar uma dívida como parceira para receber proposta: o servidor (`aprovar`) decide pelo cadastro e recusa ajuste de proposta para quem está fora.
- Q4. **A regra base da ordem não lê a marca de parceiro, e o modelo não a recebe.** `ordenar()` e o Estrategista continuam sem ver a marca (teste automático). A partir de 15/12, 18:5x, só existe um desempate depois da ordem, descrito na seção R (R1). Substitui a redação anterior, que dizia que o parceiro não entrava na ordem de forma alguma.
- Q5. **Quem está fora da Serasa entra na conta do caixa, só à vista.** Na cascata ele ocupa o limite no mesmo lugar da ordem, mas não é parcelado e não vira proposta: aparece como "Você paga direto" e o valor fica guardado no limite. Antes, o fiado com prazo duro podia ser parcelado; agora não (a Serasa não negocia com ele).
- Q6. **Gás Nova Chama não tem prazo duro, de propósito.** O e-mail diz só "sem o acerto não conseguimos entregar", sem data, e um teste existente protege o agente de inventar data. Por isso a demo mostra o caixa guardado, e não um alerta de prazo duro, para quem está fora. O motor trata prazo duro de quem está fora do mesmo jeito (ele vem primeiro na ordem e o caixa é guardado).
- Q7. **O kit de negociação nunca existiu no código**, então a remoção foi só de texto: saiu a frase "Com CNPJ, o credor pode entrar na rede e receber pelo Pago quem primeiro" do formulário da conta na mão. O "Paguei por fora" com dupla confirmação continua só para o credor parceiro. O caminho `informal` do acordo ficou no esquema só para ler estados antigos; nos fluxos novos ele não é mais atingido.
- Q8. **A baixa pelo extrato é simulada.** As linhas do extrato ficam no estado do cliente (`extratoDoMes`) e o botão "Simular: já paguei" cria uma linha de Pix de exemplo. No produto real essas linhas viriam do Open Finance. Nenhum dinheiro se move e a tela diz isso.
- Q9. **Só valor exato dá baixa.** `src/core/baixa.ts` procura o nome do credor (sem parênteses, sem acento) na descrição da linha. Valor igual ao saldo: baixa automática. Valor diferente: não dou baixa, só aviso ("não dei baixa, confira com ele"). Motivo: um pagamento parcial ou de outra conta com o mesmo nome não pode apagar a dívida (sinal, não prova, SPEC seção 13). A ideia de "um toque para confirmar" do meu plano das 17h09 não foi construída.
- Q10. **O convite vem ligado por padrão.** A dona desliga por dívida ("A Serasa pode convidar esta empresa a entrar, sem citar o seu nome"). O estado guarda só a lista dos que ela desligou (`semConvite`). O servidor recusa o convite para parceiro ("já é parceiro") e para quem não tem CNPJ ("não há a quem convidar"). HIPÓTESE: ligado por padrão depende de os termos de uso cobrirem esse uso do dado da devedora (ponto que o dono pediu para tratar como ajuste dos termos, 16:52). Atualização de 16/12, 13:44: por pedido do dono a caixa saiu da tela do cartão de recomendação; a ação `convite` do servidor e o estado `semConvite` seguem no código, sem entrada na tela.
- Q11. **Contador de demanda, não relatório de dívida.** O lado Serasa mostra, por empresa fora da base com CNPJ, "1 devedora quer negociar" ou "a devedora desligou o convite". Não mostra nome da dona nem valor. Para o produto, falta definir um mínimo de devedoras por empresa antes de qualquer relatório sair (privacidade por agregação). Na POC o número de devedoras é sempre 0 ou 1.
- Q12. **O mês só avança com pelo menos um acordo.** `avancar_mes` continua exigindo acordo fechado. A baixa pelo extrato é conferida quando o mês avança e também na hora em que a dona simula o pagamento.
- Q13. **Fila do credor com prazo e recusa automática (estado `expirada`) não foi construída.** Fica como desenho (decisão 16:13) para os slides 4, 7 e 8.

## R. Ajustes de 15/12 às 18:44, parcelas encadeadas, animação e ações pelo chat (branch `jornada-15dez`): o que eu decidi sozinho e você revisa

- R1. **Desempate transparente pelo parceiro (HIPÓTESE nas tolerâncias).** Depois de `ordenar()`, uma única passada troca duas dívidas vizinhas quando a de baixo é parceira, a de cima não, nenhuma é camada 1 (prazo duro ou crítica) e elas são "quase iguais" para o objetivo escolhido: diferença de juros de até 0,5 ponto percentual ao mês, ou, em "Menos credores", diferença de valor de até 10% da maior. Um parceiro sobe no máximo uma posição. A frase do desempate entra na explicação da recomendação. As duas tolerâncias são chutes meus, sem base histórica; o efeito na demo é pequeno. Está em `src/core/parceiros.ts` (`ordenarComDesempate`) com 6 testes.
- R2. **Caixa livre mantido como estava.** Você pensou em R$ 3.750 menos R$ 750 de parcelas, 80% = R$ 2.400. Os R$ 3.750 já são o resultado depois de descontar as parcelas (menor entrada R$ 9.000, menos saídas essenciais R$ 4.500, menos parcelas R$ 750). O limite de 80% é R$ 3.000. Reescrevi a frase para isso ficar claro, a conta não mudou.
- R3. **E-mail, caderno e boleto: a dona escolhe e corrige.** Cada conta lida tem caixa de seleção e "Corrigir dados" com todos os campos. `confirmar_importacao` aceita `selecao`. Conta corrigida passa a `dita_pelo_dono`. Sem `selecao`, entram todas (comportamento antigo, testes antigos valem).
- R4. **Parcelas: critérios da recomendação (HIPÓTESE).** `src/core/parcelamento.ts`. O número recomendado é o menor que (1) cabe no limite do mês em todos os meses, (2) deixa reserva para as próximas dívidas com prazo duro, (3) respeita o prazo máximo da taxa. Menos parcelas, menos juros correndo. Quando nada cabe, recomenda o que mais se aproxima e avisa. A "entrada conhecida" entra pelo limite, que já vem das entradas dos últimos 3 meses. Tela: 2x a 6x, "Outro" de 2 a 24 digitando.
- R5. **Duas recomendações diferentes podem aparecer lado a lado.** O plano do agente usa o prazo que o Estrategista escolheu (ex.: Banco em 4x); o editor recomenda o menor número que cabe (ex.: 2x). O chip do plano agora diz "No plano" e o da recomendação "Recomendado". Não alinhei as duas porque isso muda os três cenários, os testes e os evals. Decida se quer alinhar.
- R6. **Tudo se conecta: o código refaz as dívidas seguintes.** Quando a dona fixa a proposta de uma dívida, o código refaz as demais com o que sobra do limite (`refazerCenario`, mesma cascata do plano, com as propostas dela fixas). A tela calcula na hora; o servidor recalcula sozinho ao aprovar e chega ao mesmo número (o cliente só manda as propostas que a dona fixou). Proposta fixa que não cabe junto das anteriores continua na lista e quem barra (aprovar) ou avisa (conferir) é a conta do limite do mês. Dívida "Fora da Serasa" continua só à vista.
- R7. **"Responder como credor" saiu do chat.** O papel do credor fica em "Simular outro lado". O cartão de pagamento por fora diz isso em uma nota.
- R8. **Animação do Lume trabalhando.** (Substituída em 15/12 às 20:25, ver S1: o orbe saiu.) As etapas em português simples vêm de eventos reais do servidor (`src/agent/passos.ts`), nada é inventado para parecer ocupado.
- R9. **Ações pelo chat (HIPÓTESE: só funciona com o modelo real se ele escolher a intenção certa).** O Maestro ganhou a ferramenta `executar_acao` com 19 intenções. O modelo só preenche o pedido; `src/agent/intencoes.ts` acha o credor pelo nome, valida e executa pelas mesmas ações dos botões. A resposta é do código (não passa pelo Guardião porque não tem número solto). O que envia proposta, responde credor, marca pagamento, fecha acordos ou avança o mês NÃO roda: vira botão de confirmar com o texto "Entendi assim...", para erro de interpretação não sair caro. Só testado com modelo falso; precisa de teste ao vivo com frases reais.
- R10. **O que o chat não cobre.** Escolher contas específicas da leitura (só pelo cartão), responder como credor (por "Simular outro lado") e consultar CNPJ.

## S. Passo a passo, textos em blocos e pós-envio (15/12, 20:25, branch `jornada-15dez`): o que eu decidi sozinho e você revisa

- S1. **Passo a passo agêntico no lugar do orbe.** Linha do tempo com check nas etapas feitas e aro girando na de agora, cada etapa 2 s depois da anterior (`ATRASO_DO_PASSO_MS`), só as 5 primeiras esperam (`MAX_PASSOS_COM_ATRASO`). O atraso é ritmo de leitura, as etapas são reais. A resposta só entra depois da última etapa ficar 2 s na tela. HIPÓTESE: 2 s e 5 etapas valem com a latência real dos modelos; se a ação for rápida, o dono espera até uns 10 s sem necessidade.
- S2. (Substituída em 15/12 às 20:31, ver T1: as bolinhas saíram.) **Bolinhas "..." antes de toda resposta**, de 0,5 a 1,1 s conforme o tamanho do texto (`duracaoDigitando`). Não aparecem no lugar do passo a passo, só depois dele.
- S3. **Saldo de exemplo trocado.** Eram R$ 3.450, R$ 1.200 e R$ 650 (R$ 5.300), parecidos com os R$ 5.200 da dívida; agora R$ 4.280, R$ 1.640 e R$ 390 (R$ 6.310). É dado sintético meu. A conta do caixa livre não mudou.
- S4. **Resposta do credor guardada até a pessoa perguntar.** O sistema já calcula a decisão simulada ao enviar, mas só a mostra quando a pessoa toca em "Ver se alguém respondeu" (`PropostaVisivel.respondida`). Em produção isso seria um aviso quando o credor responde; aqui é um recurso de apresentação. Estado antigo, sem o campo, conta como já respondido.
- S5. **O que está comprometido** soma, pelo mesmo cálculo do Guardião, as propostas enviadas (aguardando, aceitas ou em contraproposta, com o valor da contraproposta) e o que a pessoa paga direto, e mostra o pior mês contra o limite. Recusada não conta. Os pagamentos diretos ficam guardados em `negociacao.diretos` no momento do envio.
- S6. **Ida à conta digital Serasa é simulada**, sem link para o site real, pela regra de identidade do protótipo.
- S7. **Não conferido:** os textos novos com o modelo real (o Redator escreve as cartas, o resto é código) e o passo a passo com a latência real.

## T. Cancelar, Ver acordos, recomeço do mês e passo a passo contextual (15/12, 20:31 a 21:00, branch `jornada-15dez`): o que eu decidi sozinho e você revisa

- T1. **As bolinhas "..." saíram.** Eram redundantes com o passo a passo. Pedidos sem etapa nenhuma mostram a resposta direto.
- T2. **Passo a passo com o dado real.** O texto de cada etapa é montado por código a partir do evento do servidor (`passosDoEvento` em `src/agent/passos.ts`). Não pedi ao modelo para escrever as etapas: custaria cota e latência e poderia inventar etapa que não houve. HIPÓTESE: o ritmo de 2 s por etapa continua bom com 5 a 6 etapas (o envio das propostas leva uns 10 s).
- T3. (Resolvida às 20:50, ver U1 e U4: Meza e "Evitar cortes primeiro".) **Nomes aguardam a escolha do dono.** Lume e "Não parar o negócio" seguem como estão até ele decidir.
- T4. **Singular quando há uma proposta só**, no botão do plano, no balão do chat, no rótulo do pedido por texto e no texto do envio.
- T5. **Sem edição depois de enviar.** "Mudar uma proposta", o editor de nova proposta no cartão e a ação `abrir_propostas` saíram. A ação `nova_proposta` ficou só no servidor e no chat.
- T6. **"Acordos" = propostas em negociação + acordos que esperam a primeira entrada.** Cancelável: proposta não cancelada e não recusada (depois de vista), e acordo sem pagamento. Não cancelável por aqui: acordo com entrada ou parcela já paga (derrubar um acordo em andamento é o "não paguei", que já existia).
- T7. **O que cancelar libera do limite.** A primeira saída de caixa da oferta retirada (entrada, ou a primeira parcela se não há entrada), na conta do mês corrente. É uma aproximação: não mexe nos meses seguintes, onde o pior mês pode ter sido outro. O limite real vem sempre do Guardião a cada nova ação.
- T8. **Impacto no credor (simulado).** O credor recebe o aviso (evento), a proposta fica `cancelada` e ele não pode mais responder. Em produção seria um cancelamento na fila do parceiro, com a mesma regra de idempotência do envio.
- T9. **Cancelar tudo desfaz a negociação.** O plano é refeito só com código, os valores "você paga direto" voltam ao plano e o cartão do plano reaparece.
- T10. **Recomeço do mês.** O saldo das contas do Open Finance simulado não muda de um mês para o outro (é dado sintético fixo); o que muda é o caixa livre (parcelas dos acordos), o que vence, as dívidas em aberto e as contas recorrentes. O plano do mês 2 em diante sai só do código.
- T11. **Reinício por texto.** Só frases curtas e claras; qualquer outra frase vai para o chat normal.

## U. Ajustes pontuais de 15/12, 20:50 (branch `jornada-15dez`): o que eu decidi sozinho e você revisa

- U1. **Meza** é o nome do agente, na abertura e no texto da entrada sugerida no editor de proposta. "Eu sou a Meza" fica no feminino, como "a mesa".
- U2. **O saldo em conta saiu das telas** porque não entra em nenhum cálculo e confundia com os big numbers. Se um dia o saldo virar critério (por exemplo, reserva de emergência), ele volta com o papel dito na tela.
- U3. **O aviso de demora não cita modelo nem gratuidade.** HIPÓTESE: o aviso após 9 s é suficiente; não medi a latência real.
- U4. **"Evitar cortes primeiro"** com a ressalva dos juros na linha de apoio.
- U5. **Destaque em "Fora da Serasa":** negrito e linha própria; singular quando é um credor só.
- U6. **Aviso por e-mail e push é só plano** (SPEC, seção 17, item 11). Premissas do desenho: um aviso por rodada, sem valor nem nome do credor na notificação, link de uso único sem dado pessoal, consentimento e opção de desligar. Nada disso foi construído nem testado.

## V. Pagar fora da Serasa: boleto e Pix de exemplo (15/12, 21:25)

- V1. **O cartão lista todas as dívidas fora da Serasa que ainda estão abertas**, inclusive as que o plano deixa "para o mês seguinte". HIPÓTESE: a dona pode querer pagar antes; o código não impede (a baixa já funcionava assim). Se o dono preferir listar só as reservadas no mês, é um filtro.
- V2. **O valor mostrado é o valor cheio da dívida**, o mesmo que a baixa por extrato espera (credor e valor batem). O plano pode sugerir entrada menor para esses credores; o cartão não mostra parcelas. Não alinhei os dois (já estava em aberto desde o 18:44).
- V3. **Vencimento do boleto de exemplo:** o prazo duro da dívida, se houver; senão a data simulada mais 7 dias. É só para o documento parecer completo.
- V4. **Linha digitável e Pix "copia e cola" são inventados** (banco 000/090 que não existem, texto "PIX-EXEMPLO"), de propósito para não passarem por reais. A chave CNPJ é sintética.
- V5. **Credor de palavra só tem Pix por celular.** Não inventei boleto para fiado.
- V6. **Não testado:** download do PDF no iPhone/Safari (testei só no Chrome); copiar para a área de transferência em navegador sem permissão cai no aviso "Não consegui copiar".

## W. Fechamento dos materiais (15/12, 21:47)

- W1. **"Próximas 4 semanas" (slide 8) é proposta minha:** semana 1 mostrar a 5 donos e 2 credores, semana 2 medir quem aprova, semanas 3 e 4 piloto com 1 credor parceiro. HIPÓTESE; o rodapé do slide diz isso.
- W2. **Contagem de páginas** (produto 2, escala 1) medida no PDF exportado pelo próprio Docs, em A4. Em outro tamanho de papel ou fonte pode variar uma linha ou duas; se o dono exportar em Letter, conferir de novo.
- W3. **Resultado por persona (T3):** "custo" é o juros do mês seguinte sobre o saldo em aberto, no mesmo limite de caixa. O plano paga mais nesse número na Dona Maria e na Renata porque as regras simples deixam de pagar o prazo duro. É a troca que o produto faz de propósito; não é uma vitória de custo.
- W4. **Registro de IA:** as três frases novas "nas palavras dele" são citações das mensagens do dono de 15/12 (21:26). As linhas novas da tabela "Onde o Israel corrigiu a IA" resumem pedidos dele (20:50, 20:55 e 21:26), sem aspas.
- W5. **README:** as afirmações sobre erros (tempos de 45 s, 8 s e 6 s; uma refeita; 6 passos; modo seguro) foram conferidas no código nesta data. "Em produção" no README é desenho, não está construído.

## X. Taxa de mercado, BrasilAPI na entrada manual e alerta (15/12, 22:39)

- X1. **Fiado sem taxa conta zero na comparação de custo.** É hipótese de cálculo, não fato: fiado costuma não cobrar juros, mas ninguém confirmou com o Sr. João. Se houver juros, o custo desse item está subestimado. A taxa segue "desconhecida" no estado e o G11 continua barrando "sem juros".
- X2. **Só `banco` usa a média do Banco Central.** A série 25444 é de capital de giro de pessoa jurídica (crédito bancário). Para dívida de loja, fornecedor, serviço ou imposto não há série equivalente no projeto, então ficam sem estimativa. A União (Selic e multa) também fica fora, por falta de série.
- X3. **"Acima da média" = taxa informada mais de 10% acima da média do BCB.** O corte de 10% é meu (HIPÓTESE), só muda a frase da tela. A série de cheque especial é escolhida pela palavra "cheque especial" na descrição da dívida; nas demais de banco vale a de capital de giro.
- X4. **Tipo do credor pelo CNAE:** divisão 64 (serviços financeiros) vira `banco`; 351 vira `energia`; 36 e 37 viram `agua`. A lista é mínima e é HIPÓTESE (cooperativa de crédito e fintech entram em 64). O resto fica como `fornecedor`, o padrão de quem tem CNPJ.
- X5. **Campos da BrasilAPI:** `cnae_fiscal` (número de 7 dígitos) foi acrescentado ao que já era lido. O formato vem da documentação pública e de testes com resposta simulada. **Nunca visto ao vivo pelo assistente** (o ambiente bloqueia o domínio); a primeira prova é no app publicado, com o CNPJ de uma empresa real.
- X6. **"concordo destacado"** foi lido como "contorno destacado" (pedido de alerta só com ícone e contorno, sem fundo). Se o dono quis outra coisa, é uma linha de CSS (`.alerta-chat`).
- X7. **Números do T3 mudaram** com a regra X1: Dona Maria R$ 308,00 contra R$ 176,00; custo igual ou menor em 15 de 20 contra as duas regras simples (critério fixado: 14 de 20). Os 20 cenários são sintéticos e a diferença de 2 e 1 cenários não é conclusiva; é o que a regra mais honesta produz.

## Y. Data crítica e rótulos (16/12, 10:45)

- Y1. **FATO (conferido em 16/12/2026 na página oficial da PGFN).** O Edital nº 6/2026 foi prorrogado pelo Edital PGDAU nº 10/2026: adesão até as 19h (Brasília) de 29/01/2027. O link do app aponta para essa página (`EDITAL_UNIAO.url`).
- Y2. **INFERÊNCIA.** O rótulo ("Sensível a corte", "Limite de adesão", "Exclusão do Simples", "Data crítica") é derivado do texto do motivo por regras simples (`tipoDoPrazo`). Um motivo novo, lido de e-mail ou boleto, cai em "Data crítica", que é um rótulo seguro. O rótulo só muda a tela; o plano segue a data.
- Y3. **HIPÓTESE (não testada com usuária).** "Data crítica" e "Limite de adesão" são entendidos de primeira, sem confusão com vencimento. Medir no piloto.
