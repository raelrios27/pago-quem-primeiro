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
