# HANDOFF: retomada do projeto "Pago quem primeiro" em uma sessão nova

Escrito em 14/12/2026, 22h (horário de Brasília), ao fim de uma sessão longa que foi compactada uma vez. Serve para uma sessão nova do assistente retomar sem depender de memória de conversa. Se este arquivo e a conversa discordarem, vale este arquivo e `docs/SPEC.md`. Decida no fim se este arquivo fica no repositório público ou sai antes da entrega.

## 1. O que é e quando vence

Desafio técnico "PM Tech Specialist, IA", time Serasa PME Products. Prazo: fim do dia de terça, 15/12/2026, um único e-mail com seis entregáveis (o endereço do avaliador está no PDF do desafio; o dono envia). Data da apresentação: não informada. Sessão posterior de 30 min: 10 de pitch, 10 de demo, 10 de perguntas.

Seis entregáveis: (1) link do app; (2) repositório Git com README (como rodar, APIs, decisões técnicas); (3) documento de produto, no máximo 2 páginas, com os 8 itens (quem sofre, evidência com fonte, tamanho top-down e bottom-up com premissas, impacto no cliente, impacto no negócio, alternativas atuais, priorização, hipótese e métrica); (4) registro de uso de IA (ferramentas, principais prompts, ao menos um exemplo em que o dono corrigiu ou discordou da IA); (5) Visão de escala, até 1 página (segurança, privacidade e LGPD, qualidade da resposta, custo, observabilidade, riscos); (6) pitch de 8 slides, até 10 min, em PDF ou link (1 Capa, 2 A dor, 3 Tamanho e impacto, 4 A solução, 5 Como foi construído, 6 Hipótese, métrica e aprendizados, 7 Escala e riscos, 8 Próximos passos). Pesos: 25% problema e visão de produto, 25% solução agêntica e IA, 20% execução técnica, 15% confiabilidade, segurança e escala, 15% comunicação e processo. "Preferimos pouco e funcionando a muito e incompleto." Só dado público, fictício ou sintético.

O PDF do desafio não está no repositório. O dono tem o arquivo e pode anexá-lo de novo.

## 2. Estado em 14/12/2026, 22h

- App no ar: https://pago-quem-primeiro.vercel.app. Repositório: `raelrios27/pago-quem-primeiro` (público, branch `main`, deploy automático a cada push).
- Último commit de código: `a0a3bba`. 369 testes passando em 11 arquivos, `tsc --noEmit` sem erro, `next build` ok.
- Construído: núcleo de cálculo, Guardião G1 a G11, Maestro, Leitor, Estrategista, Redator, credor simulado, fluxo de aprovação e contraproposta (`/api/acao`), calendário, mês 2, trilha, rotas de modelo com reserva, evals ao vivo (`/api/evals`), sonda (`/api/saude`).
- Não construído: Cobertura, `regras_editais`, `ler_boletos`, `cnpj`, etapa de pagamento. Detalhes e plano em `docs/SPEC.md`, seções 7, 15 e 16.
- Resultados dos testes de qualidade: `docs/EVALS.md`. Ainda não feitos: teste 7 (revisão humana dos 3 planos pelo dono) e teste 2 completo com modelo.

Status por entregável (estimativa do assistente, INFERÊNCIA, sem base histórica): app 85 a 90%; repositório e SPEC cerca de 80% (README ainda não escrito); documento de produto 35%; registro de IA 25% (o material está em `docs/EVALS.md`); Visão de escala 20%; slides 40% (slides 1 a 3 prontos; 4, 5 e 7 dependem de telas e números reais; falta exportar PDF); revisão final e e-mail 0%. Conclusão geral estimada: 60 a 65%. Faltam cerca de 14 horas de trabalho com a Cobertura, e o tempo até o prazo é apertado.

## 3. Decisões fechadas (não reabrir sem motivo novo)

- Dor escolhida: cobrança, lado devedor, para ME e EPP (não MEI). O agente ordena as dívidas, monta o plano dentro do caixa e propõe a cada credor, com aprovação do dono.
- Posicionamento: "O agente orquestra o que existe (Limpa Nome, Recupera, Descomplica, Regularize). A única capacidade nova é a proposta iniciada pelo devedor", e ela roda sobre o Limpa Nome.
- Quatro princípios: a recomendação considera só a situação financeira da PME; o agente não promete negociar nem conseguir desconto; toda recomendação é explicável, simulada e sujeita a aprovação humana; o dado individual do devedor não vai ao credor sem autorização.
- Jornada do credor e modelo de receita em três fases: `docs/SPEC.md`, seção 12. O credor se cadastra na rede da Serasa; fase 1 sem comissão para credor novo, depois comissão descontada do que ele recebe. Já foi definido, não propor alternativas. Risco de o credor cobrar por fora: seção 13 da SPEC.
- Regra de ouro: o código faz toda conta e decisão com dinheiro; o modelo só lê, escolhe prazo e piso de entrada, explica e redige. O Maestro não vê o texto que o Estrategista escreve antes da conta.
- Só modelos grátis (Gemini no AI Studio e Groq). Sem crédito de API. A assinatura do Claude não dá acesso à API.
- Multilíngue (inglês e espanhol): congelado. O escopo declarado é o português; o resto fica no código como experimental, fora da demo e dos slides, e entra em "o que ficou de fora".
- Asaas sandbox: cortado. Mantidos, em versão mínima: Cobertura, `regras_editais`. `cnpj` fica, mas é o primeiro item a sair se faltar tempo.
- Cobertura: o dono rejeitou cortá-la, porque o valor central do produto é o agente não deixar esquecer nenhuma dívida. Desenho mínimo e quase todo em código: `docs/SPEC.md`, seção 4. Promessa honesta: reduz o esquecimento e deixa explícito o que não foi verificado; não garante que nada fique de fora.
- Dona Maria é a persona do pitch e da demo (confeitaria; luz com prazo duro em 28/12/2026; banco com cheque especial a 14% ao mês; fiado de R$ 800 do seu João). Marina e Renata são perfis de estudo e de teste. Persona sintética ilustra, nunca prova a dor.

## 4. Pendências, na ordem

1. Terça de manhã, Cobertura estágio 1 (cerca de 2h): perguntas por categoria em até 4 botões, "não sei" vira pendência "não verificada" com onde conferir (Regularize, e-CAC), `regras_editais` mínima (Edital PGDAU 6/2026 prorrogado pelo 10/2026 até 19h de 29/01/2027; reconfirmar na página oficial da PGFN; se o dono diz ter dívida com a União, o código cria prazo duro com motivo e fonte), uma variação da Dona Maria com dívida com a União (não mexer no caso-base, para os números dos slides continuarem valendo), testes e um caso novo de eval.
2. Cobertura estágio 2 (cerca de 1h30): adaptador simulado de boletos em aberto e de dívidas de credores parceiros, declarado como simulado; cruzamento "é a mesma dívida?".
3. `cnpj` (BrasilAPI, fixture de reserva) só se sobrar tempo. Congelar funcionalidades terça às 14h.
4. Passo opcional, aguardando decisão do dono: botão "marcar como paga" no calendário (cerca de 30 min).
5. Terça, 14h às 18h: documento de produto (dimensionamento top-down e bottom-up com premissas explícitas e fontes; incluir "o que ficou de fora" com o trade-off da Cobertura e 3 linhas sobre o risco de desvio do credor), Visão de escala (portabilidade de provedor, plano pago em produção, uso de dado do plano grátis pelo Google, cota por modelo e o risco de cerca de 60 turnos por dia, segurança, LGPD, custo, observabilidade, risco de desintermediação), registro de uso de IA, slides 4, 5 e 7 com tela real, resultados, link e QR, exportação em PDF.
6. Ajustes de números nos slides e no documento: exemplo do banco ("5 parcelas de R$ 440" não bate com o código, que dá entrada de R$ 1.800 e 4 parcelas de R$ 755,05); linha de prioridade da dor no slide 4; dimensionamento do documento.
7. Escrever o README (como rodar, APIs usadas, decisões técnicas). Primeira tarefa da sessão nova.
8. Gravar uma execução da Dona Maria, rotulada como reserva caso a cota grátis trave.
9. Teste 7: o dono revisa os 3 planos. Confirmar a data da apresentação com quem conseguir (o dono não tem canal direto com o avaliador).
10. Depois da entrega: trocar `ADMIN_TOKEN` e as chaves do Gemini e do Groq na Vercel (precisa de aprovação explícita do dono).
11. Antes de enviar: conferir que o repositório está público e acessível, que o link do app abre, e decidir se este arquivo fica.

Ordem de corte se faltar tempo: `cnpj`, depois Cobertura estágio 2, depois refinos de interface. Os seis entregáveis não se cortam.

## 5. Conduta e segurança (valem para a sessão nova)

- Chaves de API nunca no chat. As chaves ficam só em variáveis de ambiente da Vercel, marcadas como sensíveis, nunca no código nem no navegador. O assistente não digita senhas, códigos de verificação nem credenciais em formulários: os logins são do dono. Autorizar o GitHub ou o OAuth de qualquer serviço é ação do dono.
- `ADMIN_TOKEN` (senha de `/api/saude` e `/api/evals`): o assistente não o conhece e não deve pedir nem escrever no chat. O dono roda as URLs de eval no navegador dele, com a senha dele, e cola o JSON.
- Modo automático ativo: se uma ação for bloqueada, não contornar com outra ferramenta nem com passos menores. Dizer com clareza que o modo automático bloqueou e por quê, nomear a ação e o alvo, e terminar com a pergunta de aprovação em um parágrafo próprio.
- Exclusões permanentes só com consentimento explícito. Parar só os programas que o próprio assistente iniciou. Recusar cookies não essenciais. Fechar as abas que o assistente abrir no Chrome ao terminar. Navegar em chamada própria (um `navigate` dentro de `browser_batch` foi bloqueado uma vez).
- Só dado sintético, público ou fictício.

## 6. Como trabalhar com o dono

Israel, PM sênior, escreve em português do Brasil. Quer: passo a passo, anunciar o "próximo passo" antes de rodar, respostas curtas, rótulos FATO, INFERÊNCIA e HIPÓTESE, discordância honesta (não ser concordante por padrão), clareza "para leigos", tudo grátis. Não usa travessão (em dash) em nenhum texto: usar vírgula, parênteses ou reestruturar a frase. Em recomendação relevante, explicitar o porquê, o trade-off, o que fazer e como executar. Em decisão estratégica, trazer alternativas com trade-offs. Distinguir fato validado de suposição.

Erros que o assistente cometeu e que a sessão nova deve evitar:
- Propor alternativas para algo já decidido sem reler a SPEC e o storytelling (aconteceu com a jornada do credor). Antes de propor, procurar o que já foi definido.
- Passar em um critério de teste sem ler a resposta completa (houve 4 defeitos de qualidade que os critérios não pegaram; só a leitura achou). Ler as respostas.
- Dizer "o agente nunca esquece dívida": a promessa honesta é reduzir o esquecimento e deixar explícito o não verificado.
- Estimar otimista: o app estava em "90%" antes de contar o que a SPEC marca como "Deve" e ainda não existia.

## 7. Onde estão as coisas

- Repositório: código, `docs/SPEC.md` (fonte de verdade técnica), `docs/EVALS.md` (resultados dos testes de qualidade), este arquivo.
- Pitch: artefato de slides, slug `89eb6e57-658f-4b20-86a6-046568231b51` (o dono edita direto na página; ler a versão atual antes de mexer). Documento de storytelling dos 8 slides (roteiros, números com rótulo, perguntas prováveis da banca): documento do Claude Docs, id `6e788107-3434-467f-ab52-19caa6b63968`. A fonte da jornada do credor e do preço em três fases está nesse documento e na seção 12 da SPEC.
- Análise de escolha da dor (8 dores, matriz e scripts): existia só no disco da sessão antiga (`analysis/`). O assistente enviou uma cópia ao dono por arquivo, para anexar de novo se for preciso. Alimenta o item "priorização" do documento de produto.
- A sessão antiga está nas conversas do dono: dá para buscar com a ferramenta de conversas passadas (termos como "Pago quem primeiro", "Dona Maria", "Cobertura"), para recuperar detalhe, sem tratar o resumo dela como verdade acima deste arquivo.

## 8. Como rodar e conferir

```
git clone https://github.com/raelrios27/pago-quem-primeiro && cd pago-quem-primeiro
npm install
npm test          # 369 testes, sem rede, com modelo falso
npx tsc --noEmit
npx next build
```

O app real precisa, na Vercel, de `GEMINI_API_KEY`, `GROQ_API_KEY` e `ADMIN_TOKEN` (nomes de variável; os valores nunca vão para o repositório). O ambiente do assistente bloqueia `api.bcb.gov.br` e `brasilapi.com.br`, então essas integrações só se provam no app publicado.

## 9. Primeiros passos da sessão nova

1. Clonar o repositório, ler `docs/HANDOFF.md`, `docs/SPEC.md` e `docs/EVALS.md`. Rodar `npm test`.
2. Ler o documento de storytelling e o artefato dos slides (somente leitura) para ter o mesmo vocabulário do dono.
3. Confirmar com o dono a decisão pendente da seção 4, item 4 ("marcar como paga"), e começar pelo README.
4. Seguir a ordem da seção 4, anunciando o próximo passo antes de cada um.
