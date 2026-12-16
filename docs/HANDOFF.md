# HANDOFF: retomada do projeto "Pago quem primeiro" em uma sessão nova

Escrito em 14/12/2026 e revisado às 22h55 (horário de Brasília), ao fim de uma sessão longa que foi compactada uma vez. Serve para uma sessão nova do assistente continuar como se a conversa inteira tivesse começado nela. Ordem de autoridade se algo divergir: o que o dono disse na conversa nova, depois `docs/DECISOES.md`, depois `docs/SPEC.md`, depois este arquivo, depois o storytelling. Decida no fim se este arquivo fica no repositório público ou sai antes da entrega.

Leia primeiro `docs/DECISOES.md`. O assistente da sessão anterior perdeu duas definições já fechadas (a jornada do credor e o pagamento). Não repita: antes de propor qualquer coisa, procure nesses arquivos e no storytelling; ao reescrever um arquivo, compare com a versão anterior (`git diff`) e liste o que removeu.

## 1. O que é e quando vence

Desafio técnico "PM Tech Specialist, IA", time Serasa PME Products. Prazo: fim do dia de terça, 15/12/2026, um único e-mail com seis entregáveis (o endereço do avaliador está no PDF do desafio; o dono envia). Data da apresentação: não informada, e o dono não tem canal com o avaliador. Sessão posterior de 30 min: 10 de pitch, 10 de demo, 10 de perguntas.

Seis entregáveis: (1) link do app; (2) repositório Git com README (como rodar, APIs, decisões técnicas); (3) documento de produto, no máximo 2 páginas, com os 8 itens (quem sofre, evidência com fonte, tamanho top-down e bottom-up com premissas, impacto no cliente, impacto no negócio, alternativas atuais, priorização, hipótese e métrica); (4) registro de uso de IA (ferramentas, principais prompts, ao menos um exemplo em que o dono corrigiu ou discordou da IA); (5) Visão de escala, até 1 página (segurança, privacidade e LGPD, qualidade da resposta, custo, observabilidade, riscos); (6) pitch de 8 slides, até 10 min, em PDF ou link (1 Capa, 2 A dor, 3 Tamanho e impacto, 4 A solução, 5 Como foi construído, 6 Hipótese, métrica e aprendizados, 7 Escala e riscos, 8 Próximos passos). Pesos: 25% problema e visão de produto, 25% solução agêntica e IA, 20% execução técnica, 15% confiabilidade, segurança e escala, 15% comunicação e processo. "Preferimos pouco e funcionando a muito e incompleto." Só dado público, fictício ou sintético.

Regra do dono: "é imprescindível respeitar o que o case pede como artefato a ser enviado". Cada artefato (3, 4, 5) sai autônomo, com seções que espelham a lista do desafio, sem "ver outro arquivo" no lugar do conteúdo. O PDF do desafio não está no repositório; o dono o anexa de novo.

## 2. Estado em 14/12/2026, 22h40

- App no ar: https://pago-quem-primeiro.vercel.app. Repositório: `raelrios27/pago-quem-primeiro` (público, `main`, deploy automático). Último commit de código: `a0a3bba`. 369 testes passando em 11 arquivos, `tsc --noEmit` sem erro, `next build` ok.
- Construído: núcleo de cálculo, Guardião G1 a G11, Maestro, Leitor, Estrategista, Redator, credor simulado, aprovação de cenário e contraproposta (`/api/acao`), calendário, mês 2, trilha, rotas de modelo com reserva, evals ao vivo, sonda. O núcleo já tem os 7 estados de proposta; o estado do cliente guarda só aceita, contraproposta e recusada.
- Construído na noite de 14/12 (branch `noite-14dez`, publicada na `main` em 15/12 às 10h22): Cobertura (estágio 1), `regras_editais`, ajuste de cada proposta (entrada e parcelas), pagamento simulado como jornada completa, `cnpj` simulado e G12. 411 testes passando em 13 arquivos (os 5 novos cobrem a duplicidade de dívidas, ver `docs/INFERENCIAS.md` seção L). O que foi inferido está em `docs/INFERENCIAS.md`. Não construído: início das parcelas escolhido pela dona, consulta real à BrasilAPI. A jornada inteira foi percorrida na produção, com modelo real, em 15/12 (seção L). Cortado: `ler_boletos` e o cruzamento "é a mesma dívida?".
- Testes de qualidade: `docs/EVALS.md`. Não feitos: teste 7 (o dono revisa os 3 planos) e teste 2 completo com modelo.
- Status por entregável (INFERÊNCIA, sem base histórica): app 85 a 90%; repositório e SPEC cerca de 80% (README ainda não escrito); documento de produto 35%; registro de IA 25% (material em `docs/EVALS.md` e na própria conversa); Visão de escala 20%; slides 40% (1 a 3 prontos); revisão final e e-mail 0%.

## 3. Decisões fechadas

Tudo em `docs/DECISOES.md`, com as palavras do dono. Resumo do que mais pesa agora:
- O dono quer mostrar uma jornada completa, simulada, respeitando os requisitos do case. Por isso: pagamento simulado cobre entrada e parcelas ao longo dos meses (`docs/SPEC.md`, seção 6; decisão de 22h23, ampliando a versão B de 22h14); o ajuste de cada proposta pela dona será construído, e não apenas rotulado; os textos do storytelling e dos slides serão ajustados ao que a POC faz. CNPJ fica e liga ao pagamento. Estágio 2 da Cobertura cortado. Dívida com a União digitada ao vivo, sem persona nova. Cobertura e `regras_editais` só com teste automático. Refino de qualidade fica para o fim. README completo. Roteiro completo dos slides 5 a 7. Prints no lugar de gravação.
- Multilíngue congelado em português. Asaas cortado. A jornada do credor e o preço em três fases estão fechados (SPEC, seção 12).

## 4. Pendências, na ordem

Sequência de execução decidida pelo dono às 22h29 ("Sigo sua recomendação"):
- Fase 1, sem depender de código, começando hoje à noite: README (item 6), documento de produto (item 7), Visão de escala (item 9) e o esqueleto do registro de IA (item 8, com os exemplos que já existem).
- Fase 2, código, na ordem da jornada: Cobertura e `regras_editais` (item 1), ajuste da proposta (item 2), pagamento completo (item 3), CNPJ (item 4). Confirmar essa ordem com o dono antes de começar, porque ele nunca ranqueou o valor de cada um. Cronometrar o primeiro bloco. Se passar do previsto, reestimar e avisar o dono na hora, e só então aplicar as alavancas (a) e (b) da seção 5.
- Fase 3: ajustar os textos do storytelling e dos slides ao que ficou construído (item 10 e seção 6), slides 4, 5 e 7, prints, PDF, atualizar README e registro de IA com o que existe de fato, teste 7 do dono, revisão final e envio.
- Regra: o que não estiver pronto na hora de congelar vira "desenho" ou "fora da POC", declarado nos slides, no documento e no README. O dono é avisado no momento em que isso for decidido, não depois.
- Hora de congelar: definir depois do primeiro bloco de código. A fase 3 pede cerca de 5h (slides 3h, ajuste de textos e prints 1h, revisão final 1h, HIPÓTESE), então, para enviar até as 20h, o congelamento cai o mais tardar por volta das 15h (INFERÊNCIA do assistente).

Código, terça de manhã (HIPÓTESE de tempo, sem base histórica).
1. Cobertura estágio 1 e `regras_editais` mínima, cerca de 2h. Pergunta de completude por categoria, com "tenho", "não tenho" e "não sei", usando as 7 categorias do desenho como lista de dados (`docs/SPEC.md`, seção 4). "Não sei" vira lacuna marcada, com aviso no plano e onde conferir (Regularize, e-CAC). Para a União: Edital PGDAU 6/2026 prorrogado pelo 10/2026 até 19h de 29/01/2027 (FATO, várias fontes; reconfirmar na página oficial da PGFN), e o código cria prazo duro com motivo e fonte quando o dono informa a dívida, digitada ao vivo, sem persona nova. Teste automático e um print.
2. Ajuste de cada proposta pela dona, de 1,5 a 2h: quanto oferece (entrada), em quantas parcelas e a partir de quando. A tela diz se cabe no limite (G1) e se está dentro da faixa ("aceite provável" ou "será analisada", sem expor os números). O agente nunca promete desconto. Hoje o app só aprova um dos três cenários.
3. Pagamento simulado, jornada completa, de 2,5 a 3h. Definição em `docs/SPEC.md`, seção 6: "aguardando pagamento", entrada e parcelas mês a mês com o botão de avançar o mês, "Simular pagamento" e "Simular não pagamento" (o acordo cai, libera a reserva, o agente avisa e refaz o plano), caminho da rede (Pix da plataforma, favorecido conferido contra o CNPJ) e caminho do informal (botão "Paguei"). Estender o estado do cliente, a trilha, o calendário e os testes.
4. CNPJ, cerca de 1h: BrasilAPI, fixture de reserva marcada como simulada, G12 (divergência de favorecido bloqueia o pagamento).
5. Congelamento de funcionalidades: o plano era 14h de terça. Com 7 a 8h de código a partir das 8h, não cabe. A hora é definida depois do primeiro bloco de código, conforme a sequência acima.

A confirmar ao implementar: efeito de "paga" sobre a reserva e o caixa do mês (regra proposta: o valor pago sai do caixa do mês, e as parcelas seguintes seguem como parcelas em curso), e se o não pagamento de uma parcela derruba o acordo inteiro (interpretação do assistente a partir do storytelling).

Documentos e slides:
6. README completo (como rodar, APIs usadas, decisões técnicas). Não depende de código novo.
7. Documento de produto, 2 páginas, autônomo, com os 8 itens numerados e dimensionamento top-down e bottom-up com premissas e fontes. Reaproveitar o storytelling e a análise das dores. O bottom-up pode pedir uma passada nova. Incluir "o que ficou de fora" e 3 linhas sobre o risco de desvio do credor.
8. Registro de uso de IA em tabela, autônomo: ferramentas, prompts principais e correções do dono. Exemplos reais já disponíveis: o dono rejeitou cortar a Cobertura; apontou que a jornada do credor já estava definida; exigiu o pagamento simulado e depois a jornada completa; exigiu o ajuste de cada proposta; congelou o multilíngue; o assistente propôs 12 parcelas a 14% ao mês e o G9 reduziu a 6; três cenários idênticos; modelo contradizendo o plano; nome interno de campo vazando (G10); "sem juros" sem base (G11); pergunta barrada sem reescrita; o assistente apagou a definição de pagamento ao reescrever a SPEC.
9. Visão de escala, 1 página, autônoma, com seis blocos: segurança, privacidade e LGPD, qualidade da resposta, custo, observabilidade, riscos. Material: SPEC seções 2, 10, 11, 13 e 14 (portabilidade de provedor, plano pago em produção, uso de dado do plano grátis pelo Google, cota por modelo e o risco de cerca de 60 turnos por dia, desintermediação do credor).
10. Slides 4, 5 e 7 com tela real, resultados, link e QR; roteiro falado completo para 5 a 7 (base de treino do dono); exportar PDF. Antes, ajustar o storytelling e os slides ao que a POC faz (seção 6 abaixo).
11. Prints da execução e da trilha, no lugar de gravação de reserva.
12. Teste 7: o dono revisa os 3 planos. Confirmar a data da apresentação.
13. Por último, se sobrar tempo: refino de qualidade do Maestro e do Estrategista (decisão do dono: "Deixa isso pro final").
14. Antes de enviar: conferir que o repositório está público e acessível, que o link do app abre, e decidir se este arquivo fica.
15. Depois da entrega: trocar `ADMIN_TOKEN` e as chaves do Gemini e do Groq na Vercel (precisa de aprovação explícita do dono).

## 5. Capacidade de tempo (HIPÓTESE, sem base histórica, e o assistente já errou para menos)

- Linha de base antes das decisões de 14/12: cerca de 14h. Cortes aprovados às 22h07: 4,5 a 5h. Pagamento versão B às 22h14: mais 1,5h.
- Decisões de 22h23 ampliaram o escopo: a jornada de pagamento completa (entrada e parcelas, meses, queda do acordo e novo plano) em vez da versão B, de 1,5h para 2,5 a 3h; e o ajuste de cada proposta pela dona, de 1,5 a 2h.
- Soma item a item às 22h50: código de 7,0 a 8,0h (Cobertura 2h, ajuste da proposta 1,5 a 2h, pagamento completo 2,5 a 3h, CNPJ 1h) mais não código de 8,5 a 10h (README 1h, documento de produto 1,5 a 2h, registro de IA 0,5 a 1h, Visão de escala 0,5 a 1h, slides 3h, ajuste de textos e prints 1h, revisão final 1h). Total de 15,5 a 18h.
- Disponível: até cerca de 1h30 hoje à noite mais terça das 8h às 20h, no máximo 13,5h, e parte é do dono (teste 7, revisão, envio). Déficit de 2 a 4,5h.
- Decisão do dono em 22h29: seguir a recomendação do assistente, que é a alavanca (c) com (a) e (b) em reserva e a medição (d). O assistente não corta sozinho o que o dono mandou manter. Alavancas propostas: (a) pagamento completo com um botão "avançar o mês" que paga todas as parcelas do mês ou deixa uma sem pagar, em vez de um botão por parcela, economia de 0,5 a 1h; (b) ajuste da proposta só de entrada e parcelas, com o início fixo no mês seguinte, economia de 0,5h; (c) sequência: fazer primeiro os entregáveis que não dependem de código e as funcionalidades depois, na ordem de valor para a jornada, e declarar como "desenho" ou "fora da POC" o que não ficar pronto; (d) calibrar medindo o primeiro bloco de código, porque as estimativas do assistente não têm base histórica; (e) o dono trabalhar mais horas do que o previsto, o que só ele decide.
- Decidido: (c) agora; (a) e (b) só se o primeiro bloco de código mostrar estimativas baixas; (d) medir o primeiro bloco. A alavanca (e), horas extras do dono, não foi oferecida nem pedida.

## 6. O que o storytelling e os slides dizem e a POC não faz

Decisão do dono (22h23): "Tem que ajustar." Ajustar o storytelling e os slides ao que a POC faz, antes de finalizar slides e documento. A lista completa está em `docs/SPEC.md`, seção 17. Ao pé da letra: slide 4 diz que "o código lê o extrato e os boletos" e que a IA lê "foto, fala e texto" (a POC lê o extrato simulado e texto; boletos foram cortados; foto, PDF e fala não existem); o storytelling diz "português, inglês e espanhol testados" (o escopo é só português); o exemplo do banco usa "5 parcelas de R$ 440", enquanto o código dá entrada de R$ 1.800 e 4 parcelas de R$ 755,05; os selos de confiança são 4 no texto e 2 no código; o interruptor de agente único e a antecipação de recebíveis não existem; a linha de prioridade da dor no slide 4 está desatualizada. "A dona ajusta cada proposta" passa a ser verdade quando o item 2 da seção 4 estiver pronto. A regra do desafio é clara: "o que é simulado está declarado".

## 7. Conduta e segurança

- Chaves de API nunca no chat. As chaves ficam só em variáveis de ambiente da Vercel, marcadas como sensíveis, nunca no código nem no navegador. O assistente não digita senhas, códigos de verificação nem credenciais em formulários: os logins são do dono. Autorizar o GitHub ou o OAuth de qualquer serviço é ação do dono.
- `ADMIN_TOKEN` (senha de `/api/saude` e `/api/evals`): o assistente não o conhece e não deve pedir nem escrever no chat. O dono roda as URLs de eval no navegador dele e cola o JSON.
- Modo automático ativo: se uma ação for bloqueada, não contornar com outra ferramenta nem com passos menores. Dizer que o modo automático bloqueou e por quê, nomear a ação e o alvo, e terminar com a pergunta de aprovação em um parágrafo próprio.
- Exclusões permanentes só com consentimento explícito. Parar só os programas que o próprio assistente iniciou. Recusar cookies não essenciais. Fechar as abas que o assistente abrir no Chrome. Navegar em chamada própria (um `navigate` dentro de `browser_batch` foi bloqueado uma vez).
- Só dado sintético, público ou fictício.

## 8. Como trabalhar com o dono

Israel, PM sênior, escreve em português do Brasil. Quer: passo a passo, anunciar o "próximo passo" antes de rodar, respostas curtas, rótulos FATO, INFERÊNCIA e HIPÓTESE, discordância honesta (não ser concordante por padrão), clareza "para leigos", tudo grátis. Não usa travessão (em dash) em nenhum texto: usar vírgula, parênteses ou reestruturar a frase. Em recomendação relevante, explicitar o porquê, o trade-off, o que fazer e como executar. Em decisão estratégica, trazer alternativas com trade-offs. Quando ele pede para não assumir nada, esperar a aprovação. Quando ele diz "mantenha", manter.

Erros do assistente que a sessão nova deve evitar:
- Propor alternativas para algo já decidido sem reler os registros (jornada do credor).
- Reescrever um arquivo de memória longa sem comparar com a versão anterior e perder conteúdo (a definição de pagamento saiu da SPEC por isso).
- Contar como economia horas que nunca estiveram na linha de base (o botão de pagar "0,5h").
- Passar em um critério de teste sem ler a resposta completa. Ler as respostas.
- Dizer "o agente nunca esquece dívida": a promessa honesta é reduzir o esquecimento e deixar explícito o não verificado.
- Estimar otimista.

## 9. Onde estão as coisas

- Repositório: código, `docs/SPEC.md` (verdade técnica), `docs/DECISOES.md` (decisões do dono), `docs/EVALS.md` (resultados dos testes de qualidade), este arquivo.
- Pitch: artefato de slides, slug `89eb6e57-658f-4b20-86a6-046568231b51` (o dono edita direto na página; ler a versão atual antes de mexer). Storytelling dos 8 slides (roteiros, números com rótulo, perguntas prováveis da banca, e o desenho completo do produto: pagamento, pergunta de completude, estados da proposta): documento do Claude Docs, id `6e788107-3434-467f-ab52-19caa6b63968`. Pode ter sido editado depois das cópias antigas; leia a versão atual.
- Análise de escolha da dor (8 dores, matriz e scripts): só existia no disco da sessão antiga; o assistente enviou uma cópia ao dono (`Analise_escolha_da_dor_Serasa_PME.md` e um `.zip`). Alimenta o item "priorização" do documento de produto. Peça de novo ao dono, se não vier anexada.
- A sessão antiga está nas conversas do dono: busque com a ferramenta de conversas passadas ("Pago quem primeiro", "Dona Maria", "Cobertura", "pagamento simulado") para recuperar detalhe, sem tratar o resumo dela como verdade acima dos arquivos.

## 10. Como rodar e conferir

```
git clone https://github.com/raelrios27/pago-quem-primeiro && cd pago-quem-primeiro
npm install
npm test          # 513 testes, sem rede, com modelo falso
npx tsc --noEmit
npx next build
```

O app real precisa, na Vercel, de `GEMINI_API_KEY`, `GROQ_API_KEY` e `ADMIN_TOKEN` (nomes de variável; os valores nunca vão para o repositório). O ambiente do assistente bloqueia `api.bcb.gov.br` e `brasilapi.com.br`, então essas integrações só se provam no app publicado.

## 11. Primeiros passos da sessão nova

1. Clonar o repositório e ler, nesta ordem, `docs/DECISOES.md`, `docs/HANDOFF.md`, `docs/SPEC.md`, `docs/EVALS.md`. Rodar `npm test`.
2. Ler o storytelling e o artefato dos slides (somente leitura).
3. Dizer ao dono, em poucas linhas, o que entendeu e o que ainda está em aberto (seção 4), sem propor nada que contrarie `docs/DECISOES.md`.
4. Começar pelo README. Depois seguir a sequência decidida às 22h29 (seção 4: fase 1, fase 2, fase 3), anunciando o próximo passo antes de cada um.

## 12. Estado em 15/12/2026, tarde: jornada nova na branch `jornada-15dez` (NÃO está na `main`)

- A `main` (produção) continua no commit `f47ab87` (correção da duplicidade, 411 testes). Tudo desta seção está só na branch local `jornada-15dez` e **não foi publicado**: publicar na `main` exige o OK do dono depois de um teste ao vivo.
- Construído (decisões do dono de 15/12, em `docs/DECISOES.md`, seção F): conexão bancária simulada e Retrato; faixa fixa de números; caixa editável com histórico; receita extra e dívida acrescentada; pergunta-chave com 4 objetivos e 2 sugestões com o porquê; agente abrindo a conversa; aba "Visão do credor" (cadastro simulado, aceitar, recusar, contrapor, nova proposta da dona); pagamento pela conta Serasa e por fora, com taxa hipótese, confirmação dos dois lados e "a roda"; consulta de CNPJ na BrasilAPI no cadastro do credor; `/api/acao` sem 503 quando não há chave. 460 testes em 17 arquivos, `tsc` e `next build` limpos.
- Não construído (próximos passos, "fator uau"): leitor de boleto ou foto (OCR), manifesto PWA, objetivo em texto livre com confirmação, início das parcelas escolhido pela dona.
- Conferido em navegador local (sem chave de modelo): desktop e celular, conectar, retrato, objetivo, aprovar, contraproposta do credor, pagamento por fora com confirmação e pagamento pela conta Serasa. Não conferido: modelo real nesta branch, BrasilAPI ao vivo, aba Trilha em detalhe.
- Pendências do dono antes de publicar: testar a branch (preview da Vercel pede login), decidir se publica na `main`, rodar os evals 4, 5 e 6 uma vez no fim, aplicar ou recusar as 16 sugestões do storytelling, declarar a versão final dos slides.
- Lista do que muda em slides e documentos: `docs/ATUALIZACAO_SLIDES_E_DOCS.md`. Slides: nada foi editado e nada será até o dono declarar a versão final.
- 15/12, 14:17 a 14:50 (decisões em `docs/DECISOES.md`, seção F; premissas em `docs/INFERENCIAS.md`, seção O): seta nos três números; frase do agente reescrita; abertura que diz o que o Open Finance vai puxar; "Conectar" lista o que puxou e oferece e-mail, foto do caderno e foto de um boleto (simulados, documentos sintéticos em `src/fixtures/importacoes.ts`); `src/agent/importacao.ts` (o modelo lê, o código confere valor e data contra o texto, tira repetidas, barra golpe antes do modelo, a dona confirma); novas ações `ler_email`, `ler_foto`, `confirmar_importacao`, `descartar_importacao`, `fechar_levantamento`; cartão de origem em cada conta (`app/origem.tsx`); 9 contas, R$ 8.991,30. 485 testes, `tsc` e build limpos. Conferido no navegador (320, 390, desktop) com um modelo de mentira só local. NÃO conferido: o modelo real lendo os e-mails (precisa do teste do dono no preview).
- 15/12, 15:15 (decisões em `docs/DECISOES.md`, seção F; premissas em `docs/INFERENCIAS.md`, seção P): agente com nome (Lume); abertura e "Conectar" no plural e sem aviso de simulação; três linhas na pergunta-chave e uma proposta só; gaveta do Caixa livre explicada em três passos; leitura de documento tolerante e, sem modelo, por regras; erro com botões no chat; opções Manual, e-mail, Anexar cobrança (gaveta: caderno ou boleto em PDF) e continuar; ficha formatada no lugar da foto; formulário de conta (manual e completar o que o agente não leu); conta recorrente que volta no mês seguinte para conferir o valor. Falta testar com o modelo real.
- 15/12, 17:25 em diante (decisões em `docs/DECISOES.md` 17:09, 17:19 e 17:25; premissas em `docs/INFERENCIAS.md`, seção Q): dívida do credor parceiro vs fora da Serasa (`src/core/parceiros.ts`, lista fictícia em `FORA_DA_BASE`); o plano só propõe a parceiros e guarda o caixa de quem está fora ("Você paga direto"); `aprovar` recusa ajuste em dívida fora e conta o caixa guardado no limite G1; baixa automática pelo extrato com valor exato (`src/core/baixa.ts`, campos `extratoDoMes`, `baixasAutomaticas` e `semConvite` no estado); ações `simular_pagamento_direto` e `convite`; contador de demanda no lado Serasa (`Demanda` em `app/paineis.tsx`). 513 testes em 20 arquivos, `tsc` e build limpos, tela conferida no celular com modelo de mentira. NÃO construído: fila do credor com prazo e recusa automática. NÃO conferido: modelo real nesta parte e BrasilAPI ao vivo.
- 15/12, 18:44 em diante (decisões em `docs/DECISOES.md` 18:44 e 18:5x; premissas em `docs/INFERENCIAS.md`, seção R): contas lidas selecionáveis e editáveis, desempate transparente do parceiro (`ordenarComDesempate`), parcelas encadeadas (`src/core/parcelamento.ts`, `refazerCenario`, `PlanoVisivel.base` e `taxaMercado`; o servidor recalcula em `ofertasComAjustes`), animação do Lume (`app/trabalhando.tsx`, `src/agent/passos.ts`), ações pelo chat (`executar_acao` no Maestro, `src/agent/intencoes.ts`; envia/paga vira botão de confirmar). 549 testes em 23 arquivos. Congelamento de funcionalidades movido para 21h30. Não conferido com modelo real: interpretação de frases soltas no chat e a animação com latência real.
- 15/12, 20:25 em diante (decisões em `docs/DECISOES.md` 20:25; premissas em `docs/INFERENCIAS.md`, seção S): o orbe saiu e entrou o passo a passo agêntico com 2 s por etapa e as bolinhas "..." antes de toda resposta (`app/trabalhando.tsx`, `app/page.tsx`, `src/agent/passos.ts`); textos do Open Finance, levantamento e objetivo em blocos; "Decide por mim" virou "O que sugere?" (a chave interna continua `decidir_por_mim`); saldos de exemplo trocados (R$ 6.310); pós-envio com resposta do credor guardada até a pessoa perguntar (`PropostaVisivel.respondida`), ações `ver_respostas` e `ver_comprometido`, `negociacao.diretos`, 3 CTAs por momento (`botoesPosEnvio`) e passo simulado de ida à conta digital Serasa. 559 testes em 24 arquivos.
- 15/12, 20:31 em diante (decisões em `docs/DECISOES.md` 20:31; premissas em `docs/INFERENCIAS.md`, seção T): pontinhos "..." removidos; passo a passo com o dado real de cada ação; singular quando há uma proposta; "Mudar uma proposta" saiu; "Ver acordos" com seleção e "Cancelar" (proposta vira `cancelada`, credor avisado, limite devolvido, plano refeito); "Avançar o mês" recomeça o processo sem apagar o chat; "limpar o chat"/"reiniciar" zeram tudo. Nomes do agente e do objetivo aguardam a escolha do dono. 570 testes em 25 arquivos.
- 15/12, 20:50 (decisões em `docs/DECISOES.md` 20:50; premissas em `docs/INFERENCIAS.md`, seção U): agente se chama Meza; saldo das contas fora das telas; aviso de demora sem citar modelo; objetivo "Evitar cortes primeiro"; destaque em "Não mando proposta a esses credores"; aviso por e-mail e push só como plano (SPEC 17, item 11).
- 15/12, 21:25 (decisões em `docs/DECISOES.md` 21:25; premissas em `docs/INFERENCIAS.md`, seção V): cartão "Pagar direto ao credor" no chat (ação `como_pagar`) com boleto de exemplo em PDF, Pix (chave e copia e cola) e "Já paguei", que usa a baixa por extrato que já existia. Botão "Pagar fora da Serasa" depois do envio e depois de fechar os acordos ("O que está comprometido?" cede o lugar). 575 testes em 25 arquivos.
- 15/12, 21:47 (decisões em `docs/DECISOES.md` 21:47; premissas em `docs/INFERENCIAS.md`, seção W): POC declarada fechada pelo dono; sem jornada própria do credor; slides 4 a 8 e apêndice A1 publicados, README reescrito (segurança, erros, limites da IA, personas), documentos de produto (2 páginas), escala (1 página) e registro de IA atualizados. Falta do lado do dono: teste no ar, OK para publicar na `main`, evals 4, 5 e 6, PDF dos slides e envio do e-mail.
- Linha de corte combinada: 17h (se a branch não estiver pronta, vale a `main` atual), congelamento às 18h, depois documentos, evals e e-mail.
- 15/12, 22:39 (decisões em `docs/DECISOES.md` 22:39; premissas em `docs/INFERENCIAS.md`, seção X): taxa de mercado do BCB só para dívida de banco (fiado e demais sem taxa ficam fora da conta, com aviso), BCB também compara a taxa do banco com a média; BrasilAPI na conta lançada na mão com CNPJ (nome, situação e tipo pela atividade); alerta de contorno para "Fora da Serasa" no chat; botão "Pagar fora da Serasa" do pós-envio comentado, **aguardando OK do dono**. 585 testes, tsc e build verdes. T3: 15/20 e 15/20 (critério 14/20), prazo duro 8/8. Falta: teste ao vivo da BrasilAPI com CNPJ real no preview, rodar as avaliações 4, 5 e 6 (o prompt do Estrategista mudou numa linha), merge na `main` com OK.
