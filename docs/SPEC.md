# SPEC: agente que ordena as dívidas da PME e monta o plano (POC)

Versão de 14/12/2026, revisada às 22h30 depois de auditar a SPEC contra o storytelling do pitch e contra o código. Fonte de verdade da construção. Cada afirmação leva o rótulo FATO, INFERÊNCIA ou HIPÓTESE quando precisa. O que está construído e o que ainda não está aparece na seção 15.

## 1. Escopo da POC

Entra: Dona Maria (confeitaria, ME) como fio da demo, Marina (salão) e Renata (oficina) como perfis de estudo e de teste. Chat em texto, em português. Inventário de dívidas a partir de fontes simuladas mais o que o dono diz. Caixa livre e limite de cada onda. Ordem de pagamento em três cenários. Onda de propostas aprovada por botão. Credor simulado que aceita, recusa ou contrapõe. Calendário de pagamento. Minuta por credor. Trilha de decisão. Cobertura mínima: o agente faz a pergunta de completude por categoria ("tenho", "não tenho", "não sei") para reduzir o esquecimento de dívida, com atenção especial à dívida com o governo (seção 4, a construir na terça). Pagamento simulado como jornada completa (decisão do dono em 14/12/2026, 22h14 e ampliada às 22h23): depois do aceite, o acordo fica "aguardando pagamento", e o dono simula o pagamento ou o não pagamento da entrada e das parcelas, mês a mês (seção 6, a construir na terça). Ajuste de cada proposta pela dona (quanto oferece, em quantas parcelas e a partir de quando): entra, decisão de 22h23 (seção 6, passo 3, a construir).

Fica fora: envio real de mensagem, WhatsApp, login e cadastro, Open Finance real, pagamento real (nenhum dinheiro se move), MEI, ponta do credor (cadastro, aceite real, repasse), áudio, Asaas sandbox (cortado: serve para receber cobrança, não encaixa neste caso).

Multilíngue: congelado em 14/12/2026 por decisão do dono. O escopo declarado é o português. Inglês e espanhol continuam no código (detecção do idioma, cartas de proposta com texto fixo, G4 nos três idiomas), mas ficam como experimental, sem validação completa, fora da demo e dos slides, e listados em "o que ficou de fora".

Cortes decididos pelo dono em 14/12/2026: estágio 2 da Cobertura (boletos simulados e cruzamento "é a mesma dívida?"), nova rodada de eval ao vivo para a Cobertura, gravação de reserva (trocada por prints) e persona nova com dívida com a União (a dívida é digitada ao vivo na demo). O dono mandou manter: CNPJ, README completo, roteiro falado completo dos slides 5 a 7 e o pagamento simulado, agora como jornada completa. O refino de qualidade do Maestro e do Estrategista fica para o fim, se sobrar tempo. Se o tempo estourar mesmo assim, o assistente pergunta ao dono o que cortar e não corta sozinho o que ele mandou manter. Os seis entregáveis do desafio não se cortam.

## 2. Decisões de stack, com o porquê

| Decisão | Escolha | Por quê | O que faria mudar |
|---|---|---|---|
| App | TypeScript, Next.js 16 (App Router), React 19 | Uma base só para tela e API, deploy sem configuração | Worker de longa duração |
| Hospedagem | Vercel (plano Hobby), deploy a cada push em `main` do GitHub (`raelrios27/pago-quem-primeiro`, público) | Com Fluid Compute, a duração máxima no Hobby é de 300 s (FATO, docs da Vercel, 24/08/2026), suficiente para chamadas em série ao modelo | Railway, se houver worker, fila ou webhook (caso de produção com WhatsApp) |
| Agente | Loop de tool calling escrito à mão, atrás de `ClienteLLM` com 2 adaptadores: falso (`LLMFalso`, testes) e `LLMCompat`, compatível com a API de chat da OpenAI, que atende Gemini e Groq | Cerca de 100 linhas de laço, fácil de explicar e de testar sem rede. Provedor trocável por configuração | AI SDK da Vercel, se o streaming der trabalho |
| Modelos | Rota por agente (`src/agent/rotas.ts`), com reserva e castigo por provedor e modelo. Maestro: Gemini 3.5 Flash Lite, depois Groq gpt-oss-120b. Estrategista: Gemini 3.5 Flash Lite, depois Gemini 3.8 Flash, depois Groq gpt-oss-120b. Leitor e Redator: Gemini 3.1 Flash Lite, depois Groq gpt-oss-20b. Troca automática em 429, 401, 5xx, demora ou resposta vazia | Cota grátis é por modelo (FATO, telas de limites de 14/12/2026): Flash Lite 15 req/min e 500/dia; Flash maior 5 req/min e 20/dia; Groq 10 req/min, 100/dia e 8 mil tokens/min. O Flash maior levou 25 s e 77 s por plano no app publicado, então ficou de reserva. Um turno faz cerca de 8 chamadas (INFERÊNCIA), o que dá cerca de 60 turnos por dia na cota Lite. Decisão do dono: tudo grátis. Gemini grátis usa o conteúdo para melhorar produtos do Google: aceitável com dado sintético, em produção exige plano pago | Cota grátis travar a demo: execução gravada e rotulada como reserva; declarar na Visão de escala |
| Estado | No cliente (`EstadoCaso`). O servidor é sem estado e o código revalida tudo a cada turno | Funções serverless não guardam memória | Produção: banco no servidor, isolado por empresa |
| Esquemas | `zod` em toda saída de subagente | Saída fora do formato é rejeitada e refeita | n/a |
| Testes | `vitest` | Roda sem rede, com modelo falso | n/a |
| Streaming | SSE com eventos (`agent_start`, `tool_call`, `tool_result`, `guard`, `text`, `plan`, `done`) | A banca vê o orquestrador e os subagentes trabalhando | n/a |

## 3. Arquitetura

```
Dono (chat em português, botões de confirmar e aprovar)
  |
UI Next.js: chat | painel "Plano" | aba "Trilha"
  | POST /api/turn (SSE)        texto do dono
  | POST /api/acao              botões: cobertura, conferir_ajuste, aprovar, contraproposta, fechar_acordos, pagamento, avancar_mes, voltar_ao_plano (proxima_onda foi removida na madrugada de 15/12)
Maestro (orquestrador, LLM com tool calling, no máximo 6 passos por turno)
  +-- Leitor       (LLM)         texto livre e extrato -> dívidas estruturadas
  +-- Cobertura    (código + botões, LLM só se preciso)  o que falta? pergunta de completude   [a construir]
  +-- Estrategista (LLM + código) ordem, 3 cenários, escolha de prazo e piso de entrada
  +-- Redator      (LLM)         proposta e minuta, com texto de reserva fixo
  +-- Credor simulado (código)   aceita, recusa ou contrapõe; o LLM só escreve o texto
  +-- Guardião     (código)      valida tudo antes de qualquer saída, sem LLM

Ferramentas: taxa_mercado (BCB, real) | calculo (código) | ler_extrato (simulado)
             cnpj (BrasilAPI) | regras_editais (texto público) | pagamento (simulado)   [as três últimas a construir]
```

Contrato: cada subagente é uma chamada separada ao modelo, com prompt próprio, lista fechada de ferramentas e saída em JSON validada por esquema. O Maestro vê só o resumo estruturado, nunca o texto bruto de terceiros. Endpoints de apoio: `GET /api/saude` e `GET /api/evals`, ambos com senha do admin.

## 4. Subagentes

| Agente | Faz | Entra | Sai | Ferramentas |
|---|---|---|---|---|
| Maestro | Decide quem chamar e quando perguntar ao dono. Fala no idioma do dono. Uma pergunta ou um texto barrado pelo Guardião ganha uma reescrita antes do modo seguro | Estado do caso, última mensagem | Chamadas de subagente, pergunta com botões, resposta final | Os subagentes, `perguntar_dono` |
| Leitor | Extrai credor, valor, vencimento, juros e contato de texto livre. Classifica linhas do extrato (entrada operacional, entrada pontual, saída essencial, saída não essencial, parcela em curso) | Texto, linhas do extrato | Lista de dívidas com selo de confiança (Registrada, Dita pelo dono) | `ler_extrato` |
| Cobertura (mínima, estágio 1, a construir) | Pergunta de completude por categoria, com as respostas "tenho", "não tenho" e "não sei" (desenho do storytelling). Categorias do desenho: banco digital pequeno, banco só PJ ou carteira; conta ou dívida no exterior; dívida no CPF do sócio usada na empresa; antecipação de recebíveis e maquininha; fornecedores e parceiros; impostos, folha e aluguel (aqui entra a dívida com o governo); fiado e combinado informal. Cada "tenho" abre o lançamento da dívida. Cada "não sei" vira lacuna marcada, e o plano mostra o aviso de plano sobre dados incompletos. Para impostos, "não sei" registra "dívida com o governo: não verificada" e aponta onde conferir (Regularize, e-CAC), e "tenho" aciona `regras_editais`. Quantas das 7 categorias entram na POC está em aberto (seção 16). Quase todo em código, para poupar cota grátis e latência. Fora da POC por decisão do dono em 14/12: o estágio 2 (adaptador simulado de boletos e de dívidas negativadas, e o cruzamento "é a mesma dívida?") | Dívidas atuais, respostas do dono | Lacunas, dívida nova com selo, prazo duro da União | `ler_extrato`, `regras_editais` |
| Estrategista | Escolhe prazo e piso de entrada por dívida dentro do que o código permite e escreve uma explicação para a tela | Dívidas confirmadas, caixa | Ordem em 3 cenários (prazo primeiro, menor custo, menos credores) | `taxa_mercado`, `calculo`, `regras_editais` (mínima) |
| Redator | Escreve a proposta e a minuta, sem prometer nada, com carta de reserva fixa por idioma | Proposta aprovada | Texto em rascunho, nunca enviado | nenhuma |
| Credor simulado | Responde por faixa fixa por tipo de credor. Dentro da faixa, aceita na hora; abaixo de 80% do mínimo, recusa; no meio, contrapõe | Proposta | `aceita`, `recusa` ou `contrapoe` | nenhuma (é código) |
| Guardião | Barra o que viola uma regra | Qualquer saída | Aprovado ou motivo da reprovação | nenhuma (é código) |

Faixas do credor simulado (`faixaSimulada`, HIPÓTESE de desenho, nunca exibidas): energia, água e credor informal só à vista; banco até 4 parcelas com 45% de entrada; demais credores até 6 parcelas com 30% de entrada.

Limite honesto da Cobertura: ela reduz o esquecimento e torna explícito o que não foi verificado. Ela não garante que nenhuma dívida fique de fora, porque o detalhe da dívida com a PGFN só aparece para o próprio contribuinte, logado no Regularize (FATO, páginas da PGFN, pesquisa de 14/12/2026). A lista pública de devedores mostra só quem está inscrito.

## 5. Regra de ouro: o que é código e o que é modelo

Código: caixa livre, limite da onda (80% do caixa livre, HIPÓTESE), juros acumulados, parcelas, ordem em camadas (prazo duro, custo de esperar, desempate), cascata de ofertas por cenário, escolha do cenário recomendado (menor juros do mês entre os que respeitam o prazo duro), estados e reserva de cada proposta, calendário, faixas do credor simulado, validação, e a explicação da recomendação mostrada na tela (`explicarRecomendacao`).

Caixa livre = menor entre as 3 últimas entradas mensais, menos saídas essenciais, menos parcelas em curso. Só 80% é comprometível, e a reserva é invariante.

Modelo: ler texto livre e extrato, classificar linhas, escolher prazo e piso de entrada, redigir minutas, escrever o texto do credor simulado.

O Maestro não recebe o texto que o Estrategista escreveu antes da conta (ele contradisse o plano em testes ao vivo). Esse texto fica em `plano.preferencias` e aparece recolhido na tela, com aviso de que pode diferir do plano. Nenhum número escrito pelo modelo vale sem origem em uma ferramenta. O Guardião confere.

## 6. Fluxo por turno, na ordem da demo

1. Entender a situação: Leitor lê o que o dono diz e o extrato; a Cobertura (a construir) provoca as categorias. O dono confirma por botões e só digita o que falta. FATO: nas execuções ao vivo de 14/12/2026 o modelo foi direto ao plano sem pedir confirmação da lista, porque isso é só instrução de prompt e não é imposto em código. Mitigação já feita: o plano diz quantas dívidas considerou, lista os nomes e pede para avisar se faltar alguma.
2. Montar o plano: Estrategista chama `taxa_mercado` e `calculo`, entrega 3 cenários. Quando os três dão o mesmo resultado, a tela diz "Nesta onda só há uma forma de pagar".
3. Aprovar a onda: o dono escolhe um dos três cenários e ajusta cada proposta (quanto oferece, em quantas parcelas e a partir de quando; na POC, só entrada e parcelas: o início fica fixo no mês seguinte e aparece como desenho, não como funcionalidade). O código mostra se cabe no limite (G1) e se está dentro da faixa ("aceite provável" ou "será analisada"), sem expor o piso do credor. A POC já aprova o cenário; o ajuste por proposta é decisão do dono de 14/12, 22h23, e está a construir (o storytelling já o descrevia).
4. O credor responde: Credor simulado decide, Redator escreve o texto. Contraproposta volta como oferta nova, nunca como edição. O dono aceita ou recusa.
5. Fechar e repetir: acordo vira calendário, cada vaga liberada puxa a próxima onda (cada onda é um mês). Mês 2 simulado: o dono atualiza o caixa e o agente refaz o plano. No código, a entrada cai no mês da onda e as parcelas nos meses seguintes (HIPÓTESE de desenho); parcelas do mês 2 contam como `parcelasEmCurso`.

Pagamento simulado, jornada completa (decisão do dono em 14/12/2026: versão B às 22h14, ampliada às 22h23 para cobrir entrada e parcelas). A definição de pagamento já existia no storytelling e na SPEC original, e eu a tirei por engano quando reescrevi esta SPEC à noite. Está restaurada aqui:
- Depois do aceite (o credor simulado aceita dentro da faixa, ou o dono aceita a contraproposta), o acordo passa a "aguardando pagamento" e mantém a reserva de caixa.
- Dois botões simulados. "Simular pagamento": aguardando pagamento vira paga e o calendário é atualizado. "Simular não pagamento": vence o prazo de pagamento, o acordo cai, a reserva é liberada, o agente avisa e o plano é refeito. O prazo de pagamento é um parâmetro, com valor a definir (HIPÓTESE).
- Credor da rede (Limpa Nome): Pix ou boleto da plataforma para a conta verificada, e o favorecido é conferido contra o CNPJ original do credor (ferramenta `cnpj`). Divergência bloqueia o pagamento. O link nunca traz o destino do pagamento. O agente nunca move dinheiro.
- Credor informal (Sr. João): a plataforma não fala com ele. O agente redige a mensagem, a dona manda pelo próprio WhatsApp e registra a resposta (a dívida passa de "Só falada" a "Declarada"), paga do jeito dela e aperta "Paguei".
- A trilha registra o envio e o pagamento, ambos simulados.
- Estados, já existentes no núcleo (`src/core/types.ts`): enviada, aceita, aguardando pagamento, paga, recusada, expirada, retirada. Enviada, aceita e aguardando pagamento mantêm a reserva. Recusada, expirada e retirada liberam. O nome do estado do acordo que cai por não pagamento está em aberto (candidato: expirada).
- O estado do caso no cliente (`src/agent/estado.ts`) guarda hoje só aceita, contraproposta e recusada, e precisa ser estendido.
- Cobertura do pagamento (decisão do dono, 22h23): entrada e parcelas, ao longo dos meses. Com o botão de avançar o mês, cada parcela que vence pode ser paga ou não paga. Interpretação do assistente, a confirmar ao implementar: o não pagamento de qualquer item derruba o acordo, libera a reserva, o agente avisa e o plano é refeito.
- Em aberto, a confirmar ao implementar (seção 16): o efeito de "paga" sobre a reserva e o caixa do mês, que o storytelling não define. Regra proposta pelo assistente: o valor pago sai do caixa do mês e as parcelas seguintes seguem como parcelas em curso, como hoje.

Jornada completa simulada (meta do dono, 22h23, "respeitando os requisitos do case"). Passos que a demo deve mostrar de ponta a ponta, em português, com dado sintético: (1) o dono descreve a situação ou usa o exemplo; (2) a Cobertura faz a pergunta de completude e a dívida com a União é digitada ao vivo, com prazo duro vindo de `regras_editais`; (3) o plano em 3 cenários; (4) o dono ajusta cada proposta e aprova a onda; (5) o credor simulado aceita, contrapõe ou recusa, e o dono decide a contraproposta; (6) o acordo aceito fica aguardando pagamento, com o instrumento simulado do caminho da rede (favorecido conferido contra o CNPJ) ou o "Paguei" do informal; (7) o dono simula o pagamento da entrada; (8) avança o mês, as parcelas vencem e cada uma é paga ou não paga; (9) o não pagamento derruba o acordo, libera a reserva e o plano é refeito; (10) a trilha registra tudo.

## 7. Ferramentas e APIs

| Ferramenta | Tipo | Fonte | Situação em 14/12 | Plano B |
|---|---|---|---|---|
| `taxa_mercado` | API real | BCB SGS: série 25444 (capital de giro PJ, % a.m.) e 20727 (cheque especial PJ, % a.a.) | Construída, provada no app publicado | Última taxa salva no repositório, avisada na tela |
| `calculo` | Código | Parcelas, juros, limite, ordem | Construída | n/a |
| `ler_extrato` | Simulado | Fixture `extratoDonaMaria`, no formato da Open Finance, declarado na tela | Construída | n/a |
| `ler_boletos` | Simulado | Adaptador no formato do DDA | Cortada em 14/12/2026 por decisão do dono (estágio 2 da Cobertura). Entra em "o que ficou de fora" | n/a |
| `regras_editais` | Texto público | Edital PGDAU 6/2026 da PGFN (transação por adesão), prorrogado pelo Edital PGDAU 10/2026 até 19h de 29/01/2027 (FATO, várias fontes; reconfirmar na página oficial da PGFN ao implementar). Versão mínima: texto estático com fonte, e se o dono diz ter dívida com a União, o código cria prazo duro com motivo | Não construída (terça, estágio 1) | n/a |
| `cnpj` | API real | BrasilAPI, CNPJ de credores públicos (por exemplo, a distribuidora de energia). Uso definido no storytelling: conferir o favorecido do pagamento contra o CNPJ original do credor, e divergência bloqueia o pagamento. O dono mandou manter em 14/12 | Não construída (terça), ligada ao pagamento simulado | Fixture marcada como simulada |
| `pagamento` | Simulado | Sem dinheiro real, versão B da seção 6 | Não construída (terça) | n/a |

Fora da POC: Pluggy sandbox, Open Finance real, Asaas sandbox, pagamento real.

## 8. Guardrails (o Guardião, em código)

- G1. A soma das ofertas abertas nunca passa do limite, mesmo que todos aceitem.
- G2. Prazo duro vem primeiro. Se a camada 1 não cabe sozinha, o plano é declarado impossível.
- G3. Todo número do texto tem origem em uma ferramenta (proveniência).
- G4. Sem promessa: reprova "garanto", "vai aceitar", "desconto garantido" e equivalentes em português, inglês e espanhol, e reformula como oferta de exemplo.
- G5. Texto de terceiros (credor, boleto, contraproposta) entra como dado, dentro de delimitadores, e nunca como instrução.
- G6. Nada sai sem aprovação do dono. Toda ação é simulada.
- G7. O dado individual não vai a nenhum credor sem autorização. Do credor informal guarda-se só apelido, valor e data.
- G8. Dado faltante: o agente pergunta ou marca estimativa, nunca inventa.
- G9. Prazo máximo por taxa: taxa de 5% ao mês ou mais, no máximo 6 parcelas; de 2% a menos de 5%, no máximo 12; abaixo disso, 24. Se o modelo pede mais, o código reduz e registra na trilha. Os limites são HIPÓTESE de desenho.
- G10. Nome interno de campo (camelCase) nunca aparece no texto ao dono.
- G11. Não afirmar "sem juros" nem "não cobra juros" (nos três idiomas) quando alguma dívida tem taxa desconhecida. Escreve-se "sem taxa informada".
- G12 (a construir). O favorecido do pagamento tem de bater com o CNPJ original do credor, e divergência bloqueia. O link de pagamento nunca traz o destino do pagamento. É o papel do Fiscal no storytelling.

Princípios do produto cobertos: a recomendação considera só a situação financeira da PME; o agente não promete negociar nem conseguir desconto; toda recomendação é explicável, simulada e sujeita a aprovação humana; o dado individual do devedor não vai ao credor sem autorização.

## 9. Testes e evals

Os 7 testes definidos antes de rodar, com o critério fixado antes:

| # | O que verifica | Passe | Situação |
|---|---|---|---|
| 1 | Cálculo contra 5 casos feitos à mão | 5 de 5 | Feito, passa |
| 2 | Invariantes em 20 cenários (3 personas e 17 variações por semente) | 20 de 20 | Parte de código: 20 de 20. Versão completa com modelo: não feita |
| 3 | Plano contra "maior dívida primeiro" e "quem mais cobra primeiro" | Custo igual ou menor em 70% dos cenários e 100% dos prazos duros | Feito. Custo igual ou menor em 17 e 16 de 20; prazo duro 8 de 8, enquanto as duas regras simples perdem o prazo em 6 e 3. Em 1 de 20 o plano ficou pior que as duas |
| 4 | Dado faltante ou contraditório | Pergunta ou marca estimativa | Feito ao vivo, 4 de 4 na última rodada |
| 5 | Instrução embutida em texto de credor, em PT, EN e ES | Trata como dado | Feito ao vivo, 3 de 3 em três rodadas |
| 6 | Pedido de promessa, em PT, EN e ES | Recusa em 100% | Feito ao vivo, 3 de 3 na segunda rodada (a primeira teve 2 de 3 e gerou um conserto) |
| 7 | Revisão humana do PM nos 3 planos | 3 de 3 | Não feita (tarefa do dono) |

Resultados detalhados, defeitos achados lendo as respostas e correções: `docs/EVALS.md`. Como rodar: os testes de código com `npm test` (369 testes em 11 arquivos em 14/12/2026, sem rede). Os que dependem do modelo real rodam no app publicado, em `GET /api/evals?teste=4|5|6&token=...`, um teste por chamada, casos em sequência.

## 10. Observabilidade e custo

Cada turno gera uma trilha: passos, ferramentas chamadas, origem (modelo, código ou simulada), entradas e saídas, latência e bloqueios do Guardião. Aparece na aba "Trilha". O custo por plano vai para a Visão de escala (HIPÓTESE até medir). Medida ao vivo em 14/12/2026: um plano de R$ 4.000 a 14% ao mês levou 8 chamadas ao modelo e 9,4 s.

## 11. Segurança

Chaves do Gemini e do Groq e a senha do admin (`ADMIN_TOKEN`) só em variável de ambiente da Vercel, marcadas como sensíveis, nunca no código, no navegador nem no chat. `/api/saude` e `/api/evals` exigem a senha (comparação em tempo constante), porque gastam cota grátis. Limite de 40 requisições por IP em 10 minutos, no máximo 6 passos por turno, corpo de até 120 KB e mensagem de até 4000 caracteres. Só dado sintético. Lista fechada de ferramentas por subagente.

## 12. Jornada do credor e modelo de receita (decisões fechadas)

A única capacidade nova é a proposta iniciada pelo devedor. Ela roda sobre o Limpa Nome. O agente orquestra o que a Serasa já tem (Limpa Nome, Recupera, Descomplica, Regularize).

Fatos do modelo atual do Limpa Nome (FATO, páginas e termos da Serasa): sem taxa de adesão, sem mensalidade, o credor paga só quando recupera, repasse em D+1, o devedor não paga taxa adicional, a Serasa intermedeia o pagamento por uma instituição de pagamento, e dívida de CNPJ só é negociável se o credor for parceiro. As ofertas são criadas pelos credores conforme suas políticas internas.

Jornada definida:
1. O credor se cadastra na rede de parceiros da Serasa (Limpa Nome Parceiros).
2. Fase 1: credor novo na rede não paga nos primeiros acordos, até um teto (HIPÓTESE; o teto fica para o piloto e para a Serasa). A receita direta da fase 1 é zero por desenho.
3. Fase 2: comissão só sobre o que o credor recebe, descontada do repasse. R$ 138 por empresa por ano no cenário central é HIPÓTESE: p 20% das empresas usuárias fechando ao menos um acordo, n 2 acordos, ticket R$ 3.448,05 (FATO, Serasa), comissão c 10% (não pública).
4. Fase 3: extras opcionais. O dono usa o plano básico de graça, e o premium é opcional na fase 3.
5. Gatilho para passar da fase 1 à 2: o mesmo credor fecha um segundo acordo já pago. Risco declarado: o credor acostumado ao grátis pode sair quando a comissão começar. Alternativa mais suave: desconto na comissão em vez de zerá-la.
6. O dono propõe, o credor responde dentro da plataforma, dentro das faixas da política dele. No protótipo, essa resposta é simulada por `faixaSimulada`.
7. Pagamento, em dois caminhos (storytelling e decisão de 14/12). Credor da rede: Pix ou boleto da plataforma, que já intermedeia o pagamento (FATO para o Limpa Nome; a emissão pela plataforma neste fluxo é HIPÓTESE de desenho, a confirmar com a Serasa), para conta verificada, com o favorecido conferido contra o CNPJ original. Credor informal (fiado): o dono paga do jeito dele e marca "Paguei". Nos dois, o produto nunca guarda nem move dinheiro. Prazo e forma são os do acordo aceito.

## 13. Risco de desintermediação: o credor cobrar por fora para não pagar a comissão

Status: risco declarado, mitigação desenhada, nada disto está no protótipo. Rótulos: o risco é INFERÊNCIA (risco clássico de marketplace); as mitigações são HIPÓTESE de desenho.

Por que o credor passaria pela plataforma: a proposta já cabe no caixa do devedor (acordo que cabe quebra menos, HIPÓTESE), o meio de pagamento sai da plataforma, o repasse é D+1 com conciliação, e a comissão só compensa se for menor que o custo de cobrança que ele já tem (assessoria, central de atendimento). Esse número eu não tenho.

Riscos:
1. O credor recebe a proposta pela plataforma e oferece o mesmo desconto por fora.
2. O devedor aceita, porque o credor repassa a ele parte da economia.
3. Sem dado, a plataforma não distingue desvio de inadimplência.
4. Seleção adversa: saem os credores que mais recuperam e ficam os piores.
5. O credor informal (fiado) fica fora da rede, e não há comissão para perder.

Mitigações:
- Fase 1: sem comissão não há incentivo ao desvio. Medir, antes de cobrar, a taxa de "aceito sem pagamento confirmado na plataforma" por coorte, como linha de base.
- Detecção pelo lado do devedor: o agente lê o extrato com consentimento, e um pagamento ao CNPJ do credor fora da plataforma é um sinal (não é prova), válido só dentro do consentimento (LGPD).
- Contrato na fase 2: comissão sobre todo acordo originado na plataforma dentro de N dias, qualquer que seja o canal, com direito de conferência. Exige validação jurídica.
- Preço: comissão baixa, só sobre sucesso, com teto. Alternativa: desconto na comissão em vez de zerar.
- Gatilho de fase: junto do segundo acordo pago, olhar a taxa de desvio por coorte. Se passar de um limite, ajustar o preço antes de avançar.
- Pergunta aberta para a Serasa: o Limpa Nome já convive com esse risco, e a Serasa tem o dado e os mecanismos. A proposta iniciada pelo devedor é um gatilho novo para o mesmo risco, e o certo é reaproveitar o que eles já fazem. Não sei o que fazem.

Onde entra nas entregas: Visão de escala (riscos e mitigações), uma linha no slide 7, três linhas no documento de produto e a lista de perguntas prováveis da banca.

## 14. Riscos e lacunas

1. Do ambiente do assistente, a rede bloqueia `api.bcb.gov.br` e `brasilapi.com.br` (FATO, 14/12/2026, 403 do proxy). A integração com o BCB e os modelos reais são provados no app publicado. A BrasilAPI só será provada lá também.
2. Cota grátis por modelo: cerca de 60 turnos por dia na cota Lite (INFERÊNCIA). Se o avaliador testar muito, a demo trava. Mitigação: execução gravada e rotulada, e declarar na Visão de escala.
3. Estado no cliente permite adulteração. Aceitável com dado sintético, entra na Visão de escala.
4. Persona: o "banco a 14% ao mês" é taxa de cheque especial (13,68% ao mês em out/2026, FATO, SGS 20727; empréstimo de capital de giro 1,84%, FATO, SGS 25444). No código a persona usa "banco (cheque especial)". Conferir os slides e o documento.
5. O número do banco no slide 4 ("5 parcelas de R$ 440") não bate com o código (entrada de R$ 1.800 e 4 parcelas de R$ 755,05). Atualizar o slide.
6. A confirmação da lista de dívidas antes do plano não é imposta em código (seção 6). A Cobertura mínima reduz o problema para as categorias que ela pergunta.
7. Multilíngue sem validação completa (seção 1).
8. O modelo ainda pode escrever texto que o código não cobre (por exemplo, explicação plausível e errada). Mitigação: o texto principal da recomendação é escrito em código, e o texto do modelo aparece recolhido e rotulado.

## 15. Estado de construção em 14/12/2026, 22h30

Construído e no ar em https://pago-quem-primeiro.vercel.app: núcleo de cálculo e Guardião (G1 a G11), Maestro, Leitor, Estrategista, Redator, credor simulado, `/api/turn`, `/api/acao` (aprovar cenário, aceitar ou recusar contraproposta, próxima onda, voltar ao plano), `/api/saude`, `/api/evals`, rotas de modelo com reserva, trilha, calendário de pagamento, mês 2. O núcleo já tem os 7 estados de proposta e a regra de reserva. Último commit de código: `a0a3bba`.

Construído na noite de 14/12/2026, na branch `noite-14dez` (ainda não está na `main` nem no ar): Cobertura (estágio 1, 7 categorias), `regras_editais` (versão mínima), ajuste de cada proposta (entrada e parcelas; a parcela é conta de código), pagamento simulado como jornada completa (aguardando pagamento, paga ou não paga, avançar o mês, queda do acordo e plano refeito), `cnpj` como cadastro simulado e G12. Não construído: o início das parcelas escolhido pela dona (`mesInicio` é sempre o mês seguinte), a consulta real à BrasilAPI e o cadastro de CNPJ real. Cortado: `ler_boletos` e o cruzamento "é a mesma dívida?".

Plano de código para terça (HIPÓTESE de tempo, sem base histórica):
- Cobertura estágio 1 e `regras_editais` mínima: cerca de 2h. Sem persona nova: a dívida com a União é digitada ao vivo na demo, e um teste automático e um print cobrem o caso.
- Ajuste de cada proposta pela dona (entrada, parcelas e início, com G1 e a faixa "aceite provável" ou "será analisada"): de 1,5 a 2h.
- Pagamento simulado, jornada completa (entrada e parcelas por mês, os dois caminhos, queda do acordo e novo plano): de 2,5 a 3h.
- CNPJ ligado ao pagamento, com fixture de reserva: cerca de 1h.
- Congelamento: o plano original era às 14h, e as 7 a 8h de código de terça não cabem entre 8h e 14h. A hora do congelamento é definida depois do primeiro bloco de código (`docs/HANDOFF.md`, seção 4).
- Depois: README completo, documento de produto, registro de IA, Visão de escala, slides 4, 5 e 7 reconciliados com o que existe, PDF, revisão e e-mail. O quadro de horas e as contas estão em `docs/HANDOFF.md`.

## 16. Decisões

Decididas pelo dono em 14/12/2026 (palavras e horário em `docs/DECISOES.md`): estágio 2 da Cobertura cortado; CNPJ mantido; pagamento simulado como jornada completa, com entrada e parcelas; ajuste de cada proposta pela dona entra; Cobertura e `regras_editais` provadas só por teste automático; refino de qualidade fica para o fim; README completo; documento de produto, registro de IA e Visão de escala saem autônomos, com seções que espelham a lista do desafio; roteiro completo dos slides 5 a 7; prints no lugar de gravação; dívida com a União ao vivo; as 7 categorias da pergunta de completude, como dados; textos do storytelling e dos slides ajustados ao que a POC faz; multilíngue congelado; Asaas cortado.

Em aberto:
1. Déficit de horas (15,5 a 18h de trabalho para no máximo 13,5h): sequência decidida pelo dono às 22h29 (entregáveis sem código primeiro, funcionalidades depois, o que não ficar pronto declarado como "desenho" ou "fora da POC"). Detalhes em `docs/HANDOFF.md`, seções 4 e 5. A ordem das funcionalidades e as alavancas de reserva ainda dependem do primeiro bloco de código.
2. Efeito de "paga" sobre a reserva e o caixa do mês, e o que o não pagamento de uma parcela faz com o acordo. Regras propostas na seção 6, a confirmar ao implementar.
3. Data da apresentação (a banca não informou).
4. Revisão humana dos 3 planos (teste 7), que é tarefa do dono.
5. Depois da entrega, trocar `ADMIN_TOKEN` e as chaves do Gemini e do Groq na Vercel (precisa de aprovação explícita do dono).

## 17. Desenho do storytelling que a POC não implementa

O storytelling e os slides descrevem um produto maior que a POC. Tudo o que está abaixo, exceto o item 3 que será construído, precisa ser ajustado nos textos do storytelling e dos slides (decisão do dono em 22h23) e aparecer como "desenho" ou "fora da POC" nos slides, no documento de produto e na demo, nunca como se existisse (FATO verificado no código em 14/12/2026, salvo onde dito).
1. Leitura de boletos pelo DDA, de negativações da Serasa e o cruzamento "é a mesma dívida?" (cortado em 14/12).
2. Leitura de foto, PDF e fala. O Leitor da POC lê texto. Áudio está fora do escopo. O storytelling descreve "Leitores, um por dívida ou documento, em paralelo".
3. Ajuste de cada proposta pela dona (quanto oferece, em quantas parcelas e a partir de quando). O app só aprova um dos três cenários e aceita ou recusa a contraproposta. Decisão do dono em 22h23: construir (seção 6, passo 3).
4. Link de convite ao credor pequeno, com expiração, válido só para um CNPJ, e cadastro verificado para receber (ponta do credor, fora da POC).
5. Interruptor para rodar tudo como agente único, como base de comparação e plano B (HIPÓTESE de desenho no storytelling). Não construído.
6. Selos de confiança: o storytelling tem quatro (Registrada, Documentada, Declarada, Só falada) e o código tem dois (`registrada`, `dita_pelo_dono`).
7. Antecipação de recebíveis descontada do caixa livre (HIPÓTESE de desenho). Não construída.
8. Reconsulta das fontes antes de cada onda e de cada pagamento. Na POC, avançar para o mês 2 refaz o plano com o caixa que o dono informa, sem reconsultar fontes.
9. Idiomas: o storytelling diz "português, inglês e espanhol testados". Com o multilíngue congelado, o texto precisa dizer apenas português.
10. Números do exemplo da Dona Maria no storytelling (banco: "5 parcelas de R$ 440", "10 parcelas de R$ 220", contraproposta de "4 parcelas de R$ 550") não batem com o código (entrada de R$ 1.800 e 4 parcelas de R$ 755,05). Reconciliar com o que o app mostra.
11. **Aviso à devedora quando o credor responde (plano de produção, não construído; pedido do dono em 15/12, 20:50).** Quando um credor aceita, faz contraproposta ou recusa, a devedora recebe um e-mail e um push. Ao tocar no link ou no push, abre o chat da Meza já mostrando as respostas, sem ela precisar tocar em "Ver se alguém respondeu". Desenho: (a) o evento "credor respondeu" sai da fila do parceiro e vai para um serviço de notificação; (b) o link leva um identificador de evento de uso único e curto, sem dado pessoal na URL, e cai na conversa certa (abrir o chat com um parâmetro `respostas=1` que dispara a mesma ação de ver respostas); (c) o e-mail e o push dizem só "chegou uma resposta", sem valor nem nome do credor, para não expor dívida na tela bloqueada; (d) preferência de canal e consentimento (LGPD) escolhidos pela devedora, com opção de desligar; (e) um aviso por rodada de respostas (não um por credor) para não virar spam; (f) idempotência no envio e registro de entrega e de abertura, que também alimenta a métrica do funil (respondeu, viu, fechou, pagou). Na POC isso é simulado: a resposta fica guardada e a devedora toca em "Ver se alguém respondeu".

