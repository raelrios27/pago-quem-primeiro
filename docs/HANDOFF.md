# HANDOFF: retomada do projeto "Pago quem primeiro" em uma sessão nova

Escrito em 14/12/2026 e revisado às 22h40 (horário de Brasília), ao fim de uma sessão longa que foi compactada uma vez. Serve para uma sessão nova do assistente continuar como se a conversa inteira tivesse começado nela. Ordem de autoridade se algo divergir: o que o dono disse na conversa nova, depois `docs/DECISOES.md`, depois `docs/SPEC.md`, depois este arquivo, depois o storytelling. Decida no fim se este arquivo fica no repositório público ou sai antes da entrega.

Leia primeiro `docs/DECISOES.md`. O assistente da sessão anterior perdeu duas definições já fechadas (a jornada do credor e o pagamento). Não repita: antes de propor qualquer coisa, procure nesses arquivos e no storytelling; ao reescrever um arquivo, compare com a versão anterior (`git diff`) e liste o que removeu.

## 1. O que é e quando vence

Desafio técnico "PM Tech Specialist, IA", time Serasa PME Products. Prazo: fim do dia de terça, 15/12/2026, um único e-mail com seis entregáveis (o endereço do avaliador está no PDF do desafio; o dono envia). Data da apresentação: não informada, e o dono não tem canal com o avaliador. Sessão posterior de 30 min: 10 de pitch, 10 de demo, 10 de perguntas.

Seis entregáveis: (1) link do app; (2) repositório Git com README (como rodar, APIs, decisões técnicas); (3) documento de produto, no máximo 2 páginas, com os 8 itens (quem sofre, evidência com fonte, tamanho top-down e bottom-up com premissas, impacto no cliente, impacto no negócio, alternativas atuais, priorização, hipótese e métrica); (4) registro de uso de IA (ferramentas, principais prompts, ao menos um exemplo em que o dono corrigiu ou discordou da IA); (5) Visão de escala, até 1 página (segurança, privacidade e LGPD, qualidade da resposta, custo, observabilidade, riscos); (6) pitch de 8 slides, até 10 min, em PDF ou link (1 Capa, 2 A dor, 3 Tamanho e impacto, 4 A solução, 5 Como foi construído, 6 Hipótese, métrica e aprendizados, 7 Escala e riscos, 8 Próximos passos). Pesos: 25% problema e visão de produto, 25% solução agêntica e IA, 20% execução técnica, 15% confiabilidade, segurança e escala, 15% comunicação e processo. "Preferimos pouco e funcionando a muito e incompleto." Só dado público, fictício ou sintético.

Regra do dono: "é imprescindível respeitar o que o case pede como artefato a ser enviado". Cada artefato (3, 4, 5) sai autônomo, com seções que espelham a lista do desafio, sem "ver outro arquivo" no lugar do conteúdo. O PDF do desafio não está no repositório; o dono o anexa de novo.

## 2. Estado em 14/12/2026, 22h40

- App no ar: https://pago-quem-primeiro.vercel.app. Repositório: `raelrios27/pago-quem-primeiro` (público, `main`, deploy automático). Último commit de código: `a0a3bba`. 369 testes passando em 11 arquivos, `tsc --noEmit` sem erro, `next build` ok.
- Construído: núcleo de cálculo, Guardião G1 a G11, Maestro, Leitor, Estrategista, Redator, credor simulado, aprovação de cenário e contraproposta (`/api/acao`), calendário, mês 2, trilha, rotas de modelo com reserva, evals ao vivo, sonda. O núcleo já tem os 7 estados de proposta; o estado do cliente guarda só aceita, contraproposta e recusada.
- Não construído: Cobertura (estágio 1), `regras_editais`, `cnpj`, pagamento simulado versão B, G12. Cortado: `ler_boletos` e o cruzamento "é a mesma dívida?".
- Testes de qualidade: `docs/EVALS.md`. Não feitos: teste 7 (o dono revisa os 3 planos) e teste 2 completo com modelo.
- Status por entregável (INFERÊNCIA, sem base histórica): app 85 a 90%; repositório e SPEC cerca de 80% (README ainda não escrito); documento de produto 35%; registro de IA 25% (material em `docs/EVALS.md` e na própria conversa); Visão de escala 20%; slides 40% (1 a 3 prontos); revisão final e e-mail 0%.

## 3. Decisões fechadas

Tudo em `docs/DECISOES.md`, com as palavras do dono. Resumo do que mais pesa agora:
- Pagamento simulado entra, versão B (seção 4 e `docs/SPEC.md`, seção 6). CNPJ fica e liga ao pagamento. Estágio 2 da Cobertura cortado. Dívida com a União digitada ao vivo, sem persona nova. Cobertura e `regras_editais` só com teste automático. Refino de qualidade fica para o fim. README completo. Roteiro completo dos slides 5 a 7. Prints no lugar de gravação.
- Multilíngue congelado em português. Asaas cortado. A jornada do credor e o preço em três fases estão fechados (SPEC, seção 12).

## 4. Pendências, na ordem

Código, terça de manhã (HIPÓTESE de tempo, sem base histórica):
1. Cobertura estágio 1 e `regras_editais` mínima, cerca de 2h. Pergunta de completude por categoria, com "tenho", "não tenho" e "não sei" (categorias em `docs/SPEC.md`, seção 4). "Não sei" vira lacuna marcada, com aviso no plano e onde conferir (Regularize, e-CAC). Para a União: Edital PGDAU 6/2026 prorrogado pelo 10/2026 até 19h de 29/01/2027 (FATO, várias fontes; reconfirmar na página oficial da PGFN), e o código cria prazo duro com motivo e fonte quando o dono informa a dívida. Teste automático e um print.
2. Pagamento simulado, versão B, cerca de 1,5h. Definição completa em `docs/SPEC.md`, seção 6: "aguardando pagamento", "Simular pagamento", "Simular não pagamento" (o acordo cai, libera a reserva, o agente avisa e refaz o plano), caminho da rede (Pix da plataforma, favorecido conferido contra o CNPJ) e caminho do informal (botão "Paguei"). Estender o estado do cliente, a trilha, o calendário e os testes.
3. CNPJ, cerca de 1h: BrasilAPI, fixture de reserva marcada como simulada, G12 (divergência de favorecido bloqueia o pagamento).
4. Congelar funcionalidades às 14h, depois de conferir no app publicado.

Em aberto, confirmar com o dono ao implementar (`docs/SPEC.md`, seção 16): quantas das 7 categorias entram (recomendação: as 7, como dados); se o pagamento simulado cobre só a entrada ou também as parcelas (recomendação: só a entrada); efeito de "paga" sobre a reserva e o caixa do mês; ajuste de cada proposta pela dona, que o storytelling descreve e o app não tem (construir, ou reescrever o texto do slide 4).

Documentos e slides:
5. README completo (como rodar, APIs usadas, decisões técnicas). Primeira tarefa da sessão nova, sem depender de código novo.
6. Documento de produto, 2 páginas, autônomo, com os 8 itens numerados e dimensionamento top-down e bottom-up com premissas e fontes. Reaproveitar o storytelling e a análise das dores. O bottom-up pode pedir uma passada nova. Incluir "o que ficou de fora" e 3 linhas sobre o risco de desvio do credor.
7. Registro de uso de IA em tabela, autônomo: ferramentas, prompts principais e correções do dono. Exemplos reais já disponíveis: o dono rejeitou cortar a Cobertura; apontou que a jornada do credor já estava definida; exigiu o pagamento simulado; congelou o multilíngue; o assistente propôs 12 parcelas a 14% ao mês e o G9 reduziu a 6; três cenários idênticos; modelo contradizendo o plano; nome interno de campo vazando (G10); "sem juros" sem base (G11); pergunta barrada sem reescrita.
8. Visão de escala, 1 página, autônoma, com seis blocos: segurança, privacidade e LGPD, qualidade da resposta, custo, observabilidade, riscos. Material: SPEC seções 2, 10, 11, 13 e 14 (portabilidade de provedor, plano pago em produção, uso de dado do plano grátis pelo Google, cota por modelo e o risco de cerca de 60 turnos por dia, desintermediação do credor).
9. Slides 4, 5 e 7 com tela real, resultados, link e QR; roteiro falado completo para 5 a 7 (base de treino do dono); exportar PDF. Antes, reconciliar o storytelling e os slides com o que a POC faz (seção 6 abaixo).
10. Prints da execução e da trilha, no lugar de gravação de reserva.
11. Teste 7: o dono revisa os 3 planos. Confirmar a data da apresentação.
12. Por último, se sobrar tempo: refino de qualidade do Maestro e do Estrategista (decisão do dono: "Deixa isso pro final").
13. Antes de enviar: conferir que o repositório está público e acessível, que o link do app abre, e decidir se este arquivo fica.
14. Depois da entrega: trocar `ADMIN_TOKEN` e as chaves do Gemini e do Groq na Vercel (precisa de aprovação explícita do dono).

## 5. Capacidade de tempo (HIPÓTESE, sem base histórica, e o assistente já errou para menos)

- Linha de base antes das decisões de hoje: cerca de 14h de trabalho.
- Cortes aprovados: Cobertura estágio 2 (1,5h), eval ao vivo da Cobertura (0,5h), documento de produto reaproveitado (0,5 a 1h), registro de IA em tabela (0,5h), Visão de escala da SPEC (0,5h), prints no lugar de gravação (0,5h), dívida com a União ao vivo (0,5h). Total: 4,5 a 5h.
- Custo novo: pagamento simulado versão B, 1,5h. Líquido: redução de 3 a 3,5h, abaixo dos 4h que o dono pediu. Sobram 10,5 a 11h pela conta por diferença.
- Soma refeita às 22h30, item a item: código 4,5h mais não código de 8,5 a 10h (README 1h, documento de produto 1,5 a 2h, registro de IA 0,5 a 1h, Visão de escala 0,5 a 1h, slides 3h, reconciliação e prints 1h, revisão final 1h). Dá 13 a 14,5h. A conta por diferença (10,5 a 11h) e a soma item a item (13 a 14,5h) discordam, porque a linha de base de 14h era um número redondo e impreciso. Para planejar, use a soma item a item, 13 a 14h.
- Disponível: até cerca de 1h30 hoje à noite mais terça das 8h às 20h, no máximo 13h30, e parte é do dono (teste 7, revisão, envio). Folga: nenhuma, e no pior caso há déficit de cerca de 1h.
- Para caber, README e documento de produto, que não dependem de código, precisam andar hoje à noite ou em paralelo ao código. Se o relógio estourar, o assistente pergunta ao dono o que cortar. Candidatos não protegidos pelo dono: refino de qualidade (já no fim); pagamento versão B para A (0,5h); o ajuste de cada proposta pela dona, que custaria de 1,5 a 2h (HIPÓTESE) para construir e nada para apenas rotular como desenho no slide, e a recomendação do assistente é rotular, a confirmar com o dono. Protegidos pelo dono: CNPJ, README completo, roteiro completo, pagamento.

## 6. O que o storytelling e os slides dizem e a POC não faz

Reconciliar antes de finalizar slides e documento. A lista completa está em `docs/SPEC.md`, seção 17. Ao pé da letra: slide 4 diz que "o código lê o extrato e os boletos" e que a IA lê "foto, fala e texto"; que a dona "ajusta cada proposta"; o storytelling diz "português, inglês e espanhol testados"; o exemplo do banco usa "5 parcelas de R$ 440", enquanto o código dá entrada de R$ 1.800 e 4 parcelas de R$ 755,05; e a linha de prioridade da dor no slide 4 está desatualizada. O dono precisa decidir, para cada item, entre construir e rotular como desenho ou fora da POC. A regra do desafio é clara: "o que é simulado está declarado".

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
npm test          # 369 testes, sem rede, com modelo falso
npx tsc --noEmit
npx next build
```

O app real precisa, na Vercel, de `GEMINI_API_KEY`, `GROQ_API_KEY` e `ADMIN_TOKEN` (nomes de variável; os valores nunca vão para o repositório). O ambiente do assistente bloqueia `api.bcb.gov.br` e `brasilapi.com.br`, então essas integrações só se provam no app publicado.

## 11. Primeiros passos da sessão nova

1. Clonar o repositório e ler, nesta ordem, `docs/DECISOES.md`, `docs/HANDOFF.md`, `docs/SPEC.md`, `docs/EVALS.md`. Rodar `npm test`.
2. Ler o storytelling e o artefato dos slides (somente leitura).
3. Dizer ao dono, em poucas linhas, o que entendeu e o que ainda está em aberto (seção 4), sem propor nada que contrarie `docs/DECISOES.md`.
4. Começar pelo README. Depois seguir a ordem da seção 4, anunciando o próximo passo antes de cada um.
