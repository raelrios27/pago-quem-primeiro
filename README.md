# Pago quem primeiro?

Um agente de IA que ajuda o dono de uma ME ou EPP com várias dívidas a decidir por onde começar. Ele lê o que o dono diz e um extrato simulado, calcula quanto cabe no caixa, monta o plano de pagamento em três cenários e, com aprovação do dono, propõe a cada credor. Nada é enviado de verdade e nenhum dinheiro se move.

Desafio técnico "PM Tech Specialist, IA" (Serasa PME). Dor escolhida: cobrança, lado devedor.

- **App no ar:** https://pago-quem-primeiro.vercel.app
- **Repositório:** https://github.com/raelrios27/pago-quem-primeiro (deploy automático na Vercel a cada push em `main`)

> **Dados:** só dados sintéticos, públicos ou fictícios. A Dona Maria (confeitaria), a Marina (salão) e a Renata (oficina) são personagens inventadas. O extrato bancário, o credor e o pagamento são simulados e aparecem marcados assim na tela.

## Como funciona

O agente abre a conversa. A dona (ou o dono) do negócio acompanha uma faixa fixa com os números do mês e sete abas: **Retrato**, **Plano**, **Cobertura**, **Propostas**, **Visão do credor**, **Pagamentos** e **Trilha**. Quem usa a demonstração faz o papel da Dona Maria, e a aba "Visão do credor" deixa a mesma pessoa fazer o papel do credor.

1. **Conectar e entender a situação.** O agente propõe conectar as contas (Open Finance simulada) e mostra o retrato: saldo nas contas, dívidas (com credor, CNPJ de exemplo, vencimento e atraso) e caixa livre. O saldo é só informação: o que decide quanto cabe para dívida é o caixa livre. A dona pode editar o caixa (cada mudança fica num histórico com quem mudou, quando e de quanto para quanto), somar uma receita que não está no banco e acrescentar uma dívida. Também dá para contar tudo por texto.
2. **Pergunta-chave.** Antes de propor, o agente pergunta por qual linha começar: evitar cortes primeiro, menos credores, parar o acúmulo de juros, ou "decide por mim". O código calcula os três cenários (prazo primeiro, menor custo total, menos credores) e mostra **uma proposta**, a da linha escolhida, com o porquê em linguagem simples e "Mudar" em cada credor. O objetivo nunca passa por cima de um prazo duro nem do limite do mês.
3. **Aprovar a onda.** A dona escolhe uma sugestão e pode ajustar entrada e parcelas de cada proposta. Só sai o que cabe no limite do mês, mesmo que todos os credores aceitem.
4. **O credor responde (simulado).** Na aba "Visão do credor", depois de um cadastro simulado, quem usa a demonstração escolhe se o credor aceita, recusa ou contrapõe (com entrada e parcelas; a parcela é conta de código e nunca paga menos que a dívida). A contraproposta volta à dona como oferta nova: ela aceita, recusa ou manda uma nova proposta, e o ciclo recomeça.
5. **Pagar, de dois jeitos (simulado).** Pela conta digital Serasa, a plataforma divide na hora (líquido ao credor, taxa à plataforma) e o Guardião confere o favorecido (G12). Ou por fora, direto ao credor: ela informa o comprovante, o credor confirma o recebimento e só então vale. A taxa é a mesma nos dois (HIPÓTESE de 10%, não é taxa real). A aba "Pagamentos" mostra "a roda": o que cada lado recebeu.
6. **Fechar e repetir.** Ao fechar a onda, os acordos aceitos viram calendário de pagamento, e as parcelas passam a contar como parcelas em curso. O código refaz o plano do mês seguinte só com as dívidas que sobraram, sem chamar o modelo, já descontando essas parcelas do limite.

**Regra de ouro:** o código faz toda conta e toda decisão com dinheiro. O modelo só lê texto, escolhe prazo e piso de entrada dentro do que o código permite, explica e redige. Um validador em código (o Guardião) confere cada saída antes de ela chegar ao dono.

## O que está construído e o que é simulado

| Parte | Situação |
|---|---|
| Cálculo de caixa livre, limite da onda, juros, parcelas, ordem em camadas, três cenários | Código próprio, testado |
| Guardião (regras G1 a G12) | Código próprio, testado. G12: o favorecido do pagamento tem de ser o CNPJ do credor de origem |
| Maestro, Leitor, Estrategista e Redator (agentes com modelo de IA) | Construídos, com modelo real |
| Taxa de mercado | **API real** do Banco Central (SGS), com última taxa salva como plano B, avisada na tela |
| Retrato (saldo nas contas, dívidas com vencimento e atraso) | **Simulado**: conexão bancária de exemplo, no formato da Open Finance. A data da demonstração é fixa (15/12/2026) |
| Caixa editável com histórico, receita extra, dívida acrescentada | Construído, em código. Tudo que a dona declara fica marcado como "dita por você" |
| Pergunta-chave sobre o objetivo e a proposta da linha escolhida | Construída: o código escolhe o cenário e escreve o porquê; o modelo só escolhe prazo e piso de entrada e explica |
| Extrato bancário (modo conversa por texto) | **Simulado**, no formato da Open Finance |
| Credor (aceita, recusa ou contrapõe) | **Simulado**. A resposta inicial vem de faixas fixas do código; na aba "Visão do credor" quem usa a demonstração escolhe a resposta. O modelo só escreve o texto. O cadastro do credor é um clique, sem senha |
| Envio da proposta | **Simulado**. Nada sai e nenhum dinheiro se move |
| Cobertura (pergunta de completude, 7 categorias) | Construída, em código. Dívida com a União digitada pela dona; o detalhe na PGFN **não** é lido |
| Regras do edital da PGFN (`regras_editais`) | Versão mínima: texto público estático, com fonte. O prazo duro vem do código, não do modelo |
| Ajuste de cada proposta | Construído: a dona escolhe entrada e parcelas; a parcela é conta de código. Mostra se cabe no limite e "aceite provável" ou "será analisada" |
| Pagamento (aguardando pagamento, pago ou não pago, avançar o mês, queda do acordo e plano refeito) | **Simulado** de ponta a ponta. Nenhum dinheiro se move |
| Pagamento pela conta Serasa e por fora, com taxa, confirmação dos dois lados e a "roda" | **Simulado**. O percentual da taxa é HIPÓTESE de demonstração |
| CNPJ do credor e conferência do favorecido | CNPJs de exemplo **sintéticos**, gerados pelo código (não existem na Receita). A consulta ao vivo à BrasilAPI está ligada no cadastro do credor, com tempo limite e plano B; ela lê só razão social, situação, atividade e cidade, e omite o nome de empresa individual. Ainda não foi provada ao vivo pelo assistente (o ambiente dele bloqueia o domínio): a primeira prova é no app publicado |
| Trilha de decisão | Construída: cada passo, ferramenta, origem do dado e bloqueio do Guardião |
| Testes de qualidade com modelo real | Feitos para os testes 4, 5 e 6 (resultados em `docs/EVALS.md`) |

Fora desta versão: o início das parcelas escolhido pela dona (a primeira parcela vence sempre no mês seguinte), a leitura real da dívida na PGFN, o leitor de boleto ou foto (OCR) para absorver uma dívida, o app instalável (PWA) e o cruzamento "é a mesma dívida?". O estado exato de construção e o que ficou fora da POC estão em `docs/SPEC.md`, seções 15 e 17.

Escopo de idioma: **português**. O código tem trechos para inglês e espanhol, mas não foram validados e ficam fora da demo.

## Como rodar

Requisitos: Node 20 ou superior (testado com Node 22) e npm.

```bash
git clone https://github.com/raelrios27/pago-quem-primeiro
cd pago-quem-primeiro
npm install
npm test            # 570 testes em 25 arquivos, sem rede, com modelo falso
```

Os testes não precisam de chave nem de internet: usam um cliente de modelo falso (`LLMFalso`).

### Rodar o app com modelos reais

Crie um arquivo `.env.local` na raiz (ele está no `.gitignore`) com ao menos uma chave:

```bash
GEMINI_API_KEY=...     # Google AI Studio, plano grátis
GROQ_API_KEY=...       # Groq, plano grátis
ADMIN_TOKEN=...        # senha de /api/saude (sonda completa) e /api/evals
```

Depois:

```bash
npm run dev            # http://localhost:3000
```

Sem nenhuma chave, a tela abre, mas `/api/turn` e `/api/acao` respondem 503 ("Nenhum modelo de IA configurado neste ambiente").

### Variáveis de ambiente

| Variável | Para quê | Padrão |
|---|---|---|
| `GEMINI_API_KEY` | Chave do Gemini (provedor principal) | sem chave, o provedor sai da cadeia |
| `GROQ_API_KEY` | Chave do Groq (plano B) | sem chave, o provedor sai da cadeia |
| `ADMIN_TOKEN` | Senha de `/api/evals` e da sonda completa de `/api/saude` | sem ela, essas duas rotas ficam fechadas |
| `LLM_ORDEM` | Ordem dos provedores | `gemini,groq` |
| `GEMINI_MODELO_PRINCIPAL`, `GEMINI_MODELO_RAPIDO` | Troca os modelos do Gemini | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` |
| `GROQ_MODELO_PRINCIPAL`, `GROQ_MODELO_RAPIDO` | Troca os modelos do Groq | `openai/gpt-oss-120b`, `openai/gpt-oss-20b` |

As chaves ficam só no ambiente do servidor (na Vercel, como variáveis sensíveis). Nunca vão para o código nem para o navegador.

### Conferir a qualidade do código

```bash
npm test
npx next build         # gera next-env.d.ts, que o typecheck usa
npm run typecheck      # tsc --noEmit
```

Rode o `next build` (ou `npm run dev` uma vez) antes do `typecheck`: numa cópia nova do repositório, o `tsc` acusa um erro na importação de `globals.css` até o Next gerar o `next-env.d.ts`. O build do Next não repete a checagem de tipos (`next.config.mjs`), por isso o `typecheck` roda à parte.

## APIs usadas

| API | Uso | Tipo |
|---|---|---|
| Banco Central, séries SGS 25444 (capital de giro PJ, % ao mês) e 20727 (cheque especial PJ, % ao ano) | Ferramenta `taxa_mercado`: compara a taxa de cada dívida com o mercado | Pública, real, sem chave |
| BrasilAPI, `GET /api/cnpj/v1/<cnpj>` | Cadastro do credor: conferir razão social e situação de uma empresa | Pública, real, sem chave, com tempo limite de 6 s e plano B (HIPÓTESE sobre os campos da resposta, a confirmar no primeiro teste ao vivo) |
| Gemini (API compatível com OpenAI, `generativelanguage.googleapis.com/v1beta/openai`) | Agentes Maestro, Estrategista, Leitor e Redator, com tool calling | Real, plano grátis |
| Groq (`api.groq.com/openai/v1`) | Reserva dos mesmos agentes | Real, plano grátis |

A URL do Banco Central é `https://api.bcb.gov.br/dados/serie/bcdata.sgs.<série>/dados/ultimos/1?formato=json`. Se ela falhar, o app usa a última taxa salva em `src/dados/taxas.ts` (lida em 14/12/2026, referência de outubro de 2026) e a tela avisa.

### Rotas do app

| Rota | O que faz |
|---|---|
| `POST /api/turn` | Um turno de conversa. Recebe `{ estado, mensagem }` e devolve eventos em SSE |
| `POST /api/acao` | Botões: `conectar`, `ler_email` e `ler_anexo` (exemplos `caderno` e `boleto_pdf`; leitura simulada de documentos sintéticos, o modelo lê e o código confere; sem modelo, o código lê o que tem forma fixa), `adicionar_conta` (conta na mão, ou completar uma que o agente não conseguiu ler; com `recorrente` opcional), `abrir_anexar` e `abrir_conta_manual` (só abrem tela no aparelho, o servidor recusa), `confirmar_importacao`, `descartar_importacao`, `fechar_levantamento`, `editar_caixa`, `adicionar_receita`, `objetivo`, `cobertura`, `conferir_ajuste`, `simular_pagamento_direto` (dívida de credor fora da Serasa: simula um Pix de exemplo e dá baixa pelo extrato simulado), `convite` (liga ou desliga o convite do credor fora da base), `aprovar` (um dos três cenários, com ajustes opcionais: por dívida, `totalReais`, `entradaReais` e `parcelas`), `contraproposta` (aceitar ou recusar), `credor_responde`, `nova_proposta`, `consultar_cnpj`, `fechar_acordos`, `pagamento` (pago ou não pago, pela conta Serasa ou por fora), `credor_confirma`, `avancar_mes`, `voltar_ao_plano`. As ações que não usam modelo funcionam mesmo sem chave de modelo |
| `GET /api/saude` | Mostra os provedores configurados e se os modelos existem na conta. Com `?token=`, roda uma sonda que gasta cota |
| `GET /api/evals?teste=4\|5\|6&token=` | Roda os testes de qualidade com modelo real, um por chamada |

## Arquitetura

```
Dono (chat em português, botões de aprovar)
  |
UI Next.js: chat | aba Plano | aba Propostas | aba Trilha
  | POST /api/turn (SSE)   POST /api/acao (botões)
Maestro (orquestrador, tool calling, até 6 passos por turno)
  +-- Leitor        modelo     texto livre e extrato -> dívidas estruturadas
  +-- Estrategista  modelo + código   escolhe prazo e piso de entrada; o código monta os 3 cenários
  +-- Redator       modelo     proposta e minuta, com texto de reserva fixo
  +-- Credor simulado   código   aceita, recusa ou contrapõe por faixa fixa
  +-- Guardião          código   valida toda saída, sem modelo

Ferramentas: taxa_mercado (BCB, real) | calculo (código) | ler_extrato (simulado)
```

Cada subagente é uma chamada separada ao modelo, com prompt próprio, lista fechada de ferramentas e saída em JSON validada por `zod`. O Maestro vê só o resumo estruturado, nunca o texto bruto de terceiros.

Estrutura do código:

```
app/            tela (page.tsx) e rotas de API
src/core/       cálculo puro: caixa, juros, ordem, ondas, cenários, credor simulado, Guardião
src/agent/      Maestro, subagentes, laço de tool calling, rotas de modelo, trilha, ações
src/fixtures/   personas, extrato simulado e 20 cenários de teste
src/dados/      última taxa salva do Banco Central
tests/          testes automáticos (vitest)
docs/           SPEC.md (verdade técnica) e EVALS.md (testes de qualidade)
```

## Decisões técnicas

| Decisão | Por quê |
|---|---|
| Conta e decisão com dinheiro em código, modelo só lê, escolhe e explica | A conta tem resposta certa. Modelo errando uma parcela é erro de dinheiro. O texto principal da recomendação também é escrito em código |
| Laço de tool calling escrito à mão (cerca de 100 linhas) | Fácil de explicar e de testar sem rede, e o provedor é trocável por configuração |
| Um cliente só (`LLMCompat`) para Gemini e Groq, atrás de uma interface `ClienteLLM` | Os dois falam a API de chat da OpenAI. Trocar de provedor é configuração. Os testes usam um cliente falso |
| Rota de modelo por agente, com reserva e castigo por modelo | A cota grátis é por modelo. O Maestro, que chama várias vezes por turno, fica num modelo Lite de cota alta. Em 429, 401, 5xx, demora ou resposta vazia, o próximo da cadeia assume |
| Estado do caso no cliente, servidor sem estado | Funções serverless não guardam memória. Em troca, o código revalida tudo a cada turno. Em produção seria banco no servidor |
| `zod` em toda saída de subagente | Saída fora do formato é rejeitada e refeita uma vez |
| Streaming por SSE (`agent_start`, `tool_call`, `tool_result`, `guard`, `text`, `plan`, `done`) | A tela mostra o orquestrador e os subagentes trabalhando e alimenta a aba Trilha |
| Tudo grátis (Gemini e Groq, sem crédito de API) | Decisão do projeto. O custo disso é cota limitada e uso de dados pelo plano grátis do Google, aceitável só porque os dados são sintéticos |
| Uma rodada por credor: a proposta e, no máximo, uma contraproposta | Recorte da POC. Negociação em várias rodadas fica para depois |

Parâmetros de desenho que são **hipótese**, sem base pública: só 80% do caixa livre é comprometível, e os limites de parcelas por taxa do G9 (taxa de 5% ao mês ou mais, no máximo 6 parcelas; de 2% a menos de 5%, 12; abaixo disso, 24). As faixas do credor simulado também são hipótese e nunca aparecem na tela.

## Segurança e limites do agente

O Guardião é um conjunto de regras em código, sem modelo, que roda antes de qualquer saída. As regras vivem em `src/core/guardian.ts` (G3, G4, G5, G10, G11), `src/core/wave.ts` e `src/core/cenarios.ts` (limite e prazo duro), `src/agent/acoes.ts` (G1 na aprovação), `src/agent/leitor.ts` e `src/agent/estrategista.ts` (G8 e G9):

| Regra | O que barra |
|---|---|
| G1 | A soma das ofertas abertas passar do limite, mesmo que todos aceitem |
| G2 | Prazo duro não vir primeiro. Se ele não cabe sozinho no caixa, o plano é declarado impossível |
| G3 | Número no texto sem origem em uma ferramenta |
| G4 | Promessa ("garanto", "vai aceitar", "desconto garantido") |
| G5 | Texto de terceiro tratado como instrução. Ele entra como dado, dentro de delimitadores |
| G8 | Dado faltante inventado. O agente pergunta ou marca estimativa |
| G9 | Prazo longo demais para a taxa. O código reduz e registra na trilha |
| G10 | Nome interno de campo na resposta ao dono |
| G11 | Afirmar "sem juros" quando a taxa é desconhecida |

Nada sai sem aprovação do dono, e toda ação é simulada. O dado individual do devedor não vai a nenhum credor sem autorização, e do credor informal guarda-se só apelido, valor e data.

Na API: limite de 40 requisições por IP em 10 minutos, corpo de até 120 KB, mensagem de até 4000 caracteres e no máximo 6 passos por turno. `/api/evals` e a sonda de `/api/saude` exigem `ADMIN_TOKEN` (comparação em tempo constante), porque gastam cota.

## Testes

- **Código, sem rede:** `npm test` roda 513 testes. Eles cobrem o cálculo (5 casos feitos à mão), as invariantes em 20 cenários, a comparação do plano contra "pagar a maior dívida primeiro" e "pagar quem mais cobra primeiro", o Guardião, o laço do agente com modelo falso, a troca de provedor, as rotas, a jornada nova (retrato, objetivo, caixa com histórico), o lado do credor, o pagamento nos dois fluxos e a consulta de CNPJ com respostas simuladas.
- **Com modelo real:** `/api/evals?teste=4|5|6` cobre dado faltante ou contraditório, instrução embutida em texto de credor e pedido de promessa. Critérios definidos antes de rodar.
- **Resultados, defeitos achados e correções:** `docs/EVALS.md`.

Os testes ao vivo são uma execução por caso e por rodada, com modelo que varia. Mostram tendência, não estatística.

## Limites conhecidos

- A cota grátis dos modelos limita a demo a cerca de 60 turnos por dia (inferência). Em produção seria plano pago.
- O estado do caso vive no cliente e pode ser adulterado. É aceitável só com dado sintético.
- A taxa da plataforma (10%) é HIPÓTESE de demonstração, não é taxa real, e é a mesma nos dois jeitos de pagar de propósito. Nenhuma trava técnica impede um acordo feito inteiramente fora do app: o que protege a plataforma é a confirmação dos dois lados e o contrato com o credor (precisa de validação jurídica, que não é deste protótipo).
- O credor, o extrato, a conexão bancária e o pagamento são simulados. O protótipo prova que o plano cabe no caixa. Só um piloto com credores reais prova que eles aceitam.
- Modelos "lite" gratuitos ainda podem escrever texto plausível e errado. Por isso o texto do Estrategista aparece recolhido e rotulado na tela, e o texto principal da recomendação vem do código.

## Documentação técnica

- `docs/SPEC.md`: escopo, arquitetura, subagentes, ferramentas, guardrails, jornada do credor e riscos.
- `docs/EVALS.md`: resultados dos testes de qualidade.
