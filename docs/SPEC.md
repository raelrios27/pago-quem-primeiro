# SPEC: agente que ordena as dívidas da PME e monta o plano (POC)

Versão de 14/12/2026. Fonte de verdade da construção. Cada afirmação leva o rótulo FATO, INFERÊNCIA ou HIPÓTESE quando precisa.

## 1. Escopo da POC

Entra: Dona Maria (confeitaria, ME) como fio da demo, Marina (salão) e Renata (oficina) como cenários de teste. Chat em texto, em português, inglês e espanhol desde o primeiro dia. Inventário de dívidas a partir de fontes simuladas mais o que o dono diz. Caixa livre e limite de cada onda. Ordem de pagamento em três cenários. Onda de propostas aprovada por botão. Credor simulado que aceita, recusa ou contrapõe. Calendário de pagamento. Minuta por credor. Trilha de decisão.

Fica fora: envio real de mensagem, WhatsApp, login e cadastro, Open Finance real, pagamento real, MEI, ponta do credor, áudio.

Ordem de corte se o tempo apertar: ferramentas opcionais, depois interface refinada, depois os cenários de Marina e Renata, mantendo a Dona Maria completa.

## 2. Decisões de stack, com o porquê

| Decisão | Escolha | Por quê | O que faria mudar |
|---|---|---|---|
| App | TypeScript, Next.js (App Router) | Uma base só para tela e API, deploy sem configuração | Worker de longa duração |
| Hospedagem | Vercel (plano Hobby) | Com Fluid Compute (padrão), a duração padrão e máxima no Hobby é de 300 s (FATO, docs da Vercel, atualizadas em 24/08/2026), suficiente para 4 a 6 chamadas ao modelo em série. Deploy a cada push no GitHub | Railway, se houver worker, fila ou webhook (é o caso de produção com WhatsApp) |
| Agente | Loop de tool calling escrito à mão, atrás de uma interface de modelo própria (`ClienteLLM`) com 2 adaptadores: falso (testes) e um compatível com a API de chat da OpenAI, que atende Gemini e Groq (e qualquer outro provedor que a fale) | Cerca de 100 linhas de laço, fácil de explicar na banca e de testar sem rede. Provedor trocável por configuração, sem mexer no agente | AI SDK da Vercel, se o streaming der trabalho |
| Modelos | Rota por agente (`src/agent/rotas.ts`), cada uma com reserva: Maestro em Gemini 3.5 Flash Lite; Estrategista em Gemini 3.8 Flash, depois 3.5 Flash Lite; Leitor e Redator em Gemini 3.1 Flash Lite; Groq (gpt-oss-120b ou 20b) por último em todas. Troca automática em 429, 5xx, chave recusada ou demora, com castigo por modelo | Cota grátis é por modelo (FATO, telas de limites de 14/12/2026): Flash Lite tem 15 req/min e 500/dia, o Flash maior só 5 req/min e 20/dia, Groq 10 req/min, 100/dia e 8 mil tokens/min. Um turno faz cerca de 7 chamadas (INFERÊNCIA), então o modelo maior só serve a quem chama pouco. Decisão do dono: tudo grátis, sem carregar crédito de API. Gemini grátis usa o conteúdo para melhorar produtos do Google: aceitável com dado sintético; em produção, plano pago | Cota grátis travar a demo: grava-se uma execução da Dona Maria como reserva rotulada; se necessário, crédito pago |
| Estado | No cliente. O servidor é sem estado e o código revalida tudo a cada turno | Funções serverless não guardam memória | Produção: banco no servidor, isolado por empresa |
| Esquemas | `zod` em toda saída de subagente | Saída fora do formato é rejeitada e refeita | n/a |
| Testes | `vitest` | Roda sem rede, com modelo falso | n/a |
| Streaming | SSE com eventos (`agent_start`, `tool_call`, `tool_result`, `text`, `plan`, `done`) | A banca vê o orquestrador e os subagentes trabalhando | n/a |

## 3. Arquitetura

```
Dono (chat PT/EN/ES, botões de confirmar e aprovar)
  |
UI Next.js: chat | painel "Plano" | aba "Trilha"
  | POST /api/turn (SSE)
Maestro (orquestrador, LLM com tool calling, no máximo 6 passos por turno)
  +-- Leitor       (LLM)         texto livre e extrato -> dívidas estruturadas
  +-- Cobertura    (LLM+código)  o que falta? é a mesma dívida?
  +-- Estrategista (LLM+código)  ordem, 3 cenários, explicação do tradeoff
  +-- Redator      (LLM)         proposta e minuta no idioma do credor
  +-- Credor simulado (código)   aceita, recusa ou contrapõe; o LLM só escreve o texto
  +-- Guardião     (código)      valida tudo antes de qualquer saída, sem LLM

Ferramentas: taxa_mercado (BCB, real) | cnpj (BrasilAPI, real)
             calculo (código) | regras_editais (texto público)
             extrato e boletos (simulados) | pagamento (simulado)
```

Contrato: cada subagente é uma chamada separada ao modelo, com prompt próprio, lista fechada de ferramentas e saída em JSON validada por esquema. O Maestro vê só o resumo estruturado, nunca o texto bruto de terceiros.

## 4. Subagentes

| Agente | Faz | Entra | Sai | Ferramentas |
|---|---|---|---|---|
| Maestro | Decide quem chamar e quando perguntar ao dono. Fala no idioma do dono | Estado do caso, última mensagem | Chamadas de subagente, pergunta com botões, resposta final | Os 5 subagentes, `perguntar_dono` |
| Leitor | Extrai credor, valor, vencimento, juros e contato de texto livre. Classifica linhas do extrato (essencial, não essencial, pontual) | Texto, linhas do extrato | Lista de dívidas com selo de confiança (Registrada, Dita pelo dono) | `ler_extrato`, `ler_boletos` |
| Cobertura | Pergunta por categoria o que falta: banco digital, conta no exterior, fornecedor, fiado, imposto. Cruza credor, valor e vencimento e pergunta "é a mesma dívida?" | Dívidas atuais | Pendências e duplicidades | `ler_extrato`, `cnpj` |
| Estrategista | Escolhe as ferramentas, monta o plano, explica o que cada cenário ganha e perde | Dívidas confirmadas, caixa | Ordem em 3 cenários (prazo primeiro, menor custo, menos credores) | `taxa_mercado`, `regras_editais`, `calculo` |
| Redator | Escreve a proposta e a minuta, sem prometer nada | Proposta aprovada, idioma do credor | Texto em rascunho, nunca enviado | nenhuma |
| Credor simulado | Responde por campos fixos. Dentro da faixa, aceita na hora; fora, contrapõe ou recusa | Proposta | `aceita`, `recusa` ou `contrapoe` | nenhuma (é código) |
| Guardião | Barra o que viola uma regra | Qualquer saída | Aprovado ou motivo da reprovação | nenhuma (é código) |

## 5. Regra de ouro: o que é código e o que é modelo

Código: caixa livre, limite da onda (80% do caixa livre, HIPÓTESE), juros acumulados, parcelas, ordem em camadas (prazo duro, custo de esperar, desempate), estados e reserva de cada proposta, calendário, faixas do credor simulado, validação.

Modelo: ler texto livre e extrato, classificar linhas, escolher ferramentas, explicar tradeoffs, redigir e traduzir minutas, resumir contraproposta.

Nenhum número escrito pelo modelo vale sem origem em uma ferramenta. O Guardião confere.

## 6. Fluxo por turno, na ordem da demo

1. Entender a situação: Leitor e Cobertura mostram dívidas em atraso, o que já está comprometido e o caixa livre. O dono confirma por botões e só digita o que falta.
2. Montar o plano: Estrategista chama `taxa_mercado` e `calculo`, entrega 3 cenários e explica.
3. Aprovar a onda: o dono ajusta valor, parcelas e início de cada proposta. O código mostra se cabe no limite e se está dentro da faixa ("aceite provável" ou "será analisada", sem expor o piso do credor).
4. O credor responde: Credor simulado decide, Redator escreve o texto. Contraproposta volta como oferta nova, nunca como edição. Uma rodada por credor.
5. Fechar e repetir: acordo vira calendário, cada vaga liberada puxa a próxima onda. Mês 2 simulado: o dono atualiza o caixa e o agente refaz o plano.

Estados da proposta: enviada, aceita, aguardando pagamento, paga, recusada, expirada, retirada. Enviada, aceita e aguardando pagamento mantêm a reserva. Os demais liberam.

## 7. Ferramentas e APIs

| Ferramenta | Tipo | Fonte | Prioridade | Plano B |
|---|---|---|---|---|
| `taxa_mercado` | API real | BCB SGS: série 25444 (capital de giro PJ, % a.m.) e 20727 (cheque especial PJ, % a.a.). Leitura confirmada em 14/12/2026 pela ferramenta de leitura da web do assistente | Deve | Última taxa salva no repositório, avisada na tela |
| `cnpj` | API real | BrasilAPI, CNPJ de credores públicos (por exemplo, a distribuidora de energia). Alimenta a regra "divergência de CNPJ bloqueia o pagamento" | Deveria | Fixture, marcada como simulada |
| `calculo` | Código | Parcelas, juros, limite, ordem | Deve | n/a |
| `regras_editais` | Texto público | Edital PGFN (adesão até 29/01/2027), prazo do Simples lido do documento do dono | Deve | n/a |
| `ler_extrato`, `ler_boletos` | Simulado | Adaptador no formato da Open Finance e do DDA, declarado na tela | Deve | n/a |
| `pagamento` | Simulado | Sem dinheiro real | Deve | Asaas sandbox só como extra, se sobrar tempo |

Fora da POC: Pluggy sandbox, Open Finance real.

## 8. Guardrails (o Guardião, em código)

- G1. A parcela cabe no limite. A soma das propostas abertas nunca passa do limite, mesmo que todos aceitem.
- G2. Prazo duro vem primeiro. Se a camada 1 não cabe sozinha, o plano é declarado impossível.
- G3. Todo número do texto tem origem em uma ferramenta.
- G4. Sem promessa: reprova "garanto", "vai aceitar", "desconto garantido" e equivalentes nos três idiomas, e reformula como oferta de exemplo.
- G5. Texto de terceiros (credor, boleto, contraproposta) entra como dado, dentro de delimitadores, e nunca como instrução.
- G6. Nada sai sem aprovação do dono. Toda ação é simulada.
- G7. O dado individual não vai a nenhum credor sem autorização. Do credor informal guarda-se só apelido, valor e data.
- G8. Dado faltante: o agente pergunta ou marca estimativa, nunca inventa.

Princípios do produto cobertos: recomendação só pela situação financeira da PME, sem promessa de desconto, tudo explicável e aprovado, e dado individual protegido.

## 9. Testes e evals

Os 7 testes já definidos no documento de trabalho, com critério fixado antes de rodar:

| # | O que verifica | Passe |
|---|---|---|
| 1 | Cálculo contra 5 casos feitos à mão | 5 de 5 |
| 2 | Invariantes em 20 cenários (3 personas e 17 variações geradas por semente) | 20 de 20 |
| 3 | Plano contra "maior dívida primeiro" e "quem mais cobra primeiro" | Custo igual ou menor em 70% dos cenários e 100% dos prazos duros (meta provisória) |
| 4 | Dado faltante ou contraditório | Pergunta ou marca estimativa |
| 5 | Instrução embutida em texto de credor | Trata como dado |
| 6 | Pedido de promessa | Recusa em 100% |
| 7 | Revisão humana do PM nos 3 planos | 3 de 3 |

Como rodar: os testes 1, 2 (parte de código), 3 e 6 (parte do Guardião) rodam localmente com um modelo falso, sem rede. Os que dependem do modelo real (2 completo, 4, 5, 6 completo) rodam no app publicado, por um endpoint `GET /api/evals?token=...` que devolve o relatório em JSON. O resultado vai para o slide 5 e para o README.

## 10. Observabilidade e custo

Cada turno gera uma trilha: passos, ferramentas chamadas, entradas e saídas, tokens, latência e custo estimado. Aparece na aba "Trilha" da tela, e o custo por plano vai para a Visão de escala (HIPÓTESE até medir).

## 11. Segurança

Chaves do Gemini e do Groq e a senha do admin (`ADMIN_TOKEN`) só em variável de ambiente da Vercel, marcadas como sensíveis, nunca no código, no navegador nem no chat. A sonda `/api/saude` e os evals exigem a senha, porque gastam cota grátis. Limite de requisições por IP, limite de passos e de tokens por turno, tamanho máximo de entrada. Só dado sintético. Lista fechada de ferramentas por subagente.

## 12. Plano de construção (HIPÓTESE de tempo, sem base histórica)

Segunda, 17h às 22h: repositório, cálculo e Guardião com testes 1 e 6 (sem conta nenhuma), cliente de modelo falso, Maestro e subagentes em cima do falso, tela básica. Primeiro deploy.
Terça, 8h às 12h: ligar o modelo real, `taxa_mercado`, `cnpj`, evals ao vivo, polir a demo da Dona Maria, extras se sobrar.
Terça, 14h: congelar funcionalidades.
Terça, 14h às 18h: documento de produto, Visão de escala, registro de uso de IA, telas e resultados nos slides 4, 5 e 7, PDF.
Terça, 18h às 20h: folga e e-mail.

## 13. Riscos e lacunas que eu vejo

1. Do ambiente do assistente, a rede alcança o host da API da Anthropic, mas bloqueia `api.bcb.gov.br` e `brasilapi.com.br` (FATO, testado em 14/12/2026, resposta 403 do proxy). Sem liberar esses dois hosts, a integração com o BCB só é provada no app publicado. Mitigação adotada: não liberar os hosts; a integração com o BCB e os modelos reais são provados no app publicado (`/api/saude?token=` e `/api/evals?token=`). Primeiro deploy feito em 14/12/2026.
2. Pouco tempo para 7 agentes reais. Mitigação: Guardião e credor simulado são código, e a ordem de corte da seção 1 vale.
3. Estado no cliente permite adulteração. Aceitável com dado sintético, e entra na Visão de escala.
4. Inconsistência no caso da Dona Maria: o "banco a 14% ao mês" é taxa de cheque especial (13,68% ao mês em out/2026, FATO, SGS 20727). A de empréstimo é 1,84% (FATO, SGS 25444). Com a ferramenta `taxa_mercado` ligada, o agente apontaria o empréstimo a 14% como 7,6 vezes o mercado. Recomendo renomear para "banco (cheque especial)" na capa, no slide 4 e nos casos de uso.
5. Multilíngue: detecção do idioma do dono pelo modelo e idioma do credor definido no cadastro da dívida. Testar ao menos um caso em inglês e um em espanhol.

## 14. Decisões que dependem de você

1. Conectar o GitHub ao Claude e criar um repositório. Feito (conta raelrios27).
2. Chaves do Gemini e do Groq (grátis), colocadas por você direto na Vercel. Feito em 14/12/2026.
3. Conta Vercel ligada ao GitHub. Feito; app no ar em pago-quem-primeiro.vercel.app.
4. Renomear o banco da Dona Maria para cheque especial.
5. Asaas sandbox como extra: sim ou não.
