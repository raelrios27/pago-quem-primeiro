# Pago quem primeiro?

Um agente de IA que ajuda o dono de uma ME ou EPP com várias dívidas a decidir por onde começar. Ele lê o que o dono diz e um extrato simulado, calcula quanto cabe no caixa, monta o plano de pagamento em três cenários e, com aprovação do dono, propõe a cada credor. Nada é enviado de verdade e nenhum dinheiro se move.

Desafio técnico "PM Tech Specialist, IA" (Serasa PME). Dor escolhida: cobrança, lado devedor.

- **App no ar:** https://pago-quem-primeiro.vercel.app
- **Repositório:** https://github.com/raelrios27/pago-quem-primeiro (deploy automático na Vercel a cada push em `main`)

> **Dados:** só dados sintéticos, públicos ou fictícios. A Dona Maria (confeitaria), a Marina (salão) e a Renata (oficina) são personagens inventadas. O extrato bancário, o credor e o pagamento são simulados e aparecem marcados assim na tela.

## Como funciona

O dono conversa em português com o agente e acompanha três abas: **Plano**, **Propostas** e **Trilha**.

1. **Entender a situação.** O agente lê o texto do dono e o extrato simulado, lista as dívidas e calcula o caixa livre.
2. **Montar o plano.** O código ordena as dívidas (prazo duro primeiro, depois custo de esperar, depois desempate) e monta três cenários: prazo primeiro (o padrão), menor custo total e menos credores.
3. **Aprovar a onda.** O dono escolhe um cenário. Só sai o que cabe no limite do mês, mesmo que todos os credores aceitem.
4. **O credor responde (simulado).** Ele aceita, recusa ou contrapõe. A contraproposta volta ao dono como oferta nova, e ele aceita ou recusa.
5. **Fechar e repetir.** Ao fechar a onda, os acordos aceitos aparecem em "Acordos fechados" (entrada e parcelas), e as parcelas passam a contar como parcelas em curso. O código refaz o plano do mês seguinte só com as dívidas que sobraram, sem chamar o modelo, já descontando essas parcelas do limite.

**Regra de ouro:** o código faz toda conta e toda decisão com dinheiro. O modelo só lê texto, escolhe prazo e piso de entrada dentro do que o código permite, explica e redige. Um validador em código (o Guardião) confere cada saída antes de ela chegar ao dono.

## O que está construído e o que é simulado

| Parte | Situação |
|---|---|
| Cálculo de caixa livre, limite da onda, juros, parcelas, ordem em camadas, três cenários | Código próprio, testado |
| Guardião (regras G1 a G12) | Código próprio, testado. G12: o favorecido do pagamento tem de ser o CNPJ do credor de origem |
| Maestro, Leitor, Estrategista e Redator (agentes com modelo de IA) | Construídos, com modelo real |
| Taxa de mercado | **API real** do Banco Central (SGS), com última taxa salva como plano B, avisada na tela |
| Extrato bancário | **Simulado**, no formato da Open Finance |
| Credor (aceita, recusa ou contrapõe) | **Simulado** por faixas fixas. O modelo só escreve o texto da resposta |
| Envio da proposta | **Simulado**. Nada sai e nenhum dinheiro se move |
| Cobertura (pergunta de completude, 7 categorias) | Construída, em código. Dívida com a União digitada pela dona; o detalhe na PGFN **não** é lido |
| Regras do edital da PGFN (`regras_editais`) | Versão mínima: texto público estático, com fonte. O prazo duro vem do código, não do modelo |
| Ajuste de cada proposta | Construído: a dona escolhe entrada e parcelas; a parcela é conta de código. Mostra se cabe no limite e "aceite provável" ou "será analisada" |
| Pagamento (aguardando pagamento, pago ou não pago, avançar o mês, queda do acordo e plano refeito) | **Simulado** de ponta a ponta. Nenhum dinheiro se move |
| CNPJ e conferência do favorecido | **Simulados**: CNPJs de exemplo gerados pelo código. A consulta real à BrasilAPI não está ligada |
| Trilha de decisão | Construída: cada passo, ferramenta, origem do dado e bloqueio do Guardião |
| Testes de qualidade com modelo real | Feitos para os testes 4, 5 e 6 (resultados em `docs/EVALS.md`) |

Fora desta versão: o início das parcelas escolhido pela dona (a primeira parcela vence sempre no mês seguinte), a leitura real da dívida na PGFN, a consulta real de CNPJ, a leitura de boletos e o cruzamento "é a mesma dívida?". O estado exato de construção e o que ficou fora da POC estão em `docs/SPEC.md`, seções 15 e 17.

Escopo de idioma: **português**. O código tem trechos para inglês e espanhol, mas não foram validados e ficam fora da demo.

## Como rodar

Requisitos: Node 20 ou superior (testado com Node 22) e npm.

```bash
git clone https://github.com/raelrios27/pago-quem-primeiro
cd pago-quem-primeiro
npm install
npm test            # 407 testes em 13 arquivos, sem rede, com modelo falso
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
| Gemini (API compatível com OpenAI, `generativelanguage.googleapis.com/v1beta/openai`) | Agentes Maestro, Estrategista, Leitor e Redator, com tool calling | Real, plano grátis |
| Groq (`api.groq.com/openai/v1`) | Reserva dos mesmos agentes | Real, plano grátis |

A URL do Banco Central é `https://api.bcb.gov.br/dados/serie/bcdata.sgs.<série>/dados/ultimos/1?formato=json`. Se ela falhar, o app usa a última taxa salva em `src/dados/taxas.ts` (lida em 14/12/2026, referência de outubro de 2026) e a tela avisa.

### Rotas do app

| Rota | O que faz |
|---|---|
| `POST /api/turn` | Um turno de conversa. Recebe `{ estado, mensagem }` e devolve eventos em SSE |
| `POST /api/acao` | Botões: `cobertura`, `conferir_ajuste`, `aprovar` (um dos três cenários, com ajustes opcionais), `contraproposta` (aceitar ou recusar), `fechar_acordos`, `pagamento` (pago ou não pago), `avancar_mes`, `voltar_ao_plano` (e `proxima_onda`, o fechamento antigo sem acompanhamento de pagamento) |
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

- **Código, sem rede:** `npm test` roda 407 testes. Eles cobrem o cálculo (5 casos feitos à mão), as invariantes em 20 cenários, a comparação do plano contra "pagar a maior dívida primeiro" e "pagar quem mais cobra primeiro", o Guardião, o laço do agente com modelo falso, a troca de provedor e as rotas.
- **Com modelo real:** `/api/evals?teste=4|5|6` cobre dado faltante ou contraditório, instrução embutida em texto de credor e pedido de promessa. Critérios definidos antes de rodar.
- **Resultados, defeitos achados e correções:** `docs/EVALS.md`.

Os testes ao vivo são uma execução por caso e por rodada, com modelo que varia. Mostram tendência, não estatística.

## Limites conhecidos

- A cota grátis dos modelos limita a demo a cerca de 60 turnos por dia (inferência). Em produção seria plano pago.
- O estado do caso vive no cliente e pode ser adulterado. É aceitável só com dado sintético.
- O credor, o extrato e o pagamento são simulados. O protótipo prova que o plano cabe no caixa. Só um piloto com credores reais prova que eles aceitam.
- Modelos "lite" gratuitos ainda podem escrever texto plausível e errado. Por isso o texto do Estrategista aparece recolhido e rotulado na tela, e o texto principal da recomendação vem do código.

## Documentação técnica

- `docs/SPEC.md`: escopo, arquitetura, subagentes, ferramentas, guardrails, jornada do credor e riscos.
- `docs/EVALS.md`: resultados dos testes de qualidade.
