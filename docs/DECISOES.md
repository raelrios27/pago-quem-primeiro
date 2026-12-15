# Registro de decisões do dono

Para uma sessão nova do assistente. Antes de propor qualquer coisa, procure aqui. Se uma proposta sua contrariar uma linha deste arquivo, pergunte ao dono antes. Onde há aspas, são as palavras do dono, copiadas da conversa. O restante é registro do assistente.

Em 14/12/2026 o assistente perdeu duas definições já fechadas (a jornada do credor e o pagamento) e propôs alternativas como se estivessem em aberto. A causa foi não reler o que já existia antes de propor, e reescrever a SPEC sem comparar com a versão anterior. A regra daqui para frente: antes de propor, buscar em `docs/DECISOES.md`, `docs/SPEC.md` e no documento de storytelling. Ao reescrever um arquivo, rodar `git diff` contra a versão anterior e listar o que foi removido.

## A. Decisões de produto e de desenho (valem)

Fontes: documento de storytelling (Claude Docs, id no HANDOFF), slides, SPEC.

- Dor escolhida: cobrança, lado devedor, para ME e EPP (não MEI). Foram avaliadas oito dores; esta ficou em primeiro nas notas do dono e do assistente (notas são INFERÊNCIA, julgamento). A análise está no arquivo `Analise_escolha_da_dor_Serasa_PME.md`, que o dono guarda.
- Tese: o dono de ME ou EPP com várias dívidas trava na decisão de por onde começar (HIPÓTESE central, sem medição pública). O agente monta o plano dentro do caixa e propõe a cada credor, com aprovação do dono.
- Posicionamento: "O agente orquestra o que a Serasa já tem (Limpa Nome, Recupera, Descomplica e Regularize). A única capacidade nova é a proposta iniciada pelo devedor", e ela roda sobre o Limpa Nome.
- Quatro princípios: a recomendação considera só a situação financeira da PME; o agente não promete negociar nem conseguir desconto; toda recomendação é explicável, simulada e sujeita a aprovação humana; o dado individual do devedor não vai ao credor sem autorização.
- Personas sintéticas: Dona Maria (confeitaria, ME, fio do pitch e da demo; luz com prazo duro em 28/12/2026; banco com cheque especial a 14% ao mês; fiado de R$ 800 do Sr. João), Marina (salão, ME de serviços) e Renata (oficina, EPP com prazo do Simples). Marina e Renata são perfis de estudo e de teste. Persona sintética ilustra, nunca prova a dor.
- Três hipóteses de solução avaliadas: A Analista (3,80, escolhida), C Negociador (3,45), B Segunda opinião (3,20).
- Regra de ouro: o código faz toda conta e decisão com dinheiro; o modelo só lê, escolhe prazo e piso de entrada, explica e redige.
- Caixa livre = menor das três últimas entradas mensais, menos saídas essenciais, menos parcelas em curso. Só 80% é comprometível (HIPÓTESE). A soma das propostas abertas nunca passa do limite. Ondas de 30 dias, um mês por onda. Três cenários: prazo primeiro (padrão), menor custo total, menos credores. Ordem em camadas: prazo duro, custo de esperar, desempate. Se a camada 1 não cabe sozinha, o plano é impossível. Uma rodada por credor: a proposta e, no máximo, uma contraproposta.
- Jornada do credor e preço em três fases: `docs/SPEC.md`, seção 12. O credor se cadastra na rede da Serasa; fase 1 sem comissão para credor novo; depois comissão descontada do que ele recebe. Risco de o credor cobrar por fora: seção 13.
- Só dado sintético, público ou fictício. Tudo grátis (Gemini e Groq, sem crédito de API).

## B. Definições do desenho que já foram perdidas uma vez (não perder de novo)

Estão no storytelling, e as de pagamento estavam na SPEC original.

Pagamento
- O acordo fechado vira calendário de pagamento. A trilha registra o envio e o pagamento, ambos simulados.
- Estados da proposta: enviada, aceita, aguardando pagamento, paga, recusada, expirada, retirada. Enviada, aceita e aguardando pagamento mantêm a reserva; recusada, expirada e retirada liberam.
- Aceita e não paga até o prazo de pagamento: o acordo cai, a reserva é liberada e o agente avisa. O prazo de pagamento é um parâmetro, valor a definir (HIPÓTESE).
- Credor da rede: o Pix vai para a conta verificada, e o favorecido é conferido contra o CNPJ original. Divergência bloqueia o pagamento. O link nunca traz o destino do pagamento. O link expira e vale só para aquele CNPJ. Aceitar os termos é livre, mas receber dinheiro exige cadastro verificado e pagamento pela plataforma. O dono confirma o favorecido no próprio banco.
- Credor informal (Sr. João): a plataforma não fala com ele. O agente redige a mensagem, a dona manda pelo próprio WhatsApp e registra a resposta, que vira "Declarada". Ela paga do jeito dela e aperta "Paguei". O agente nunca move dinheiro.

Proposta e aprovação
- A proposta é da dona. O agente sugere, e ela muda três coisas: quanto oferece, em quantas parcelas e a partir de quando. O agente nunca promete desconto. A tela mostra só "aceite provável" ou "será analisada", sem os números da faixa do credor. Sem aprovação, nada sai.
- Contraproposta fecha a proposta e volta à dona como oferta nova. Se ela recusa a contraproposta, a reserva é liberada e a dívida volta ao plano na onda seguinte.

Cobertura (pergunta de completude)
- Depois de puxar as fontes, o agente pergunta por categoria, com as respostas "tenho", "não tenho" e "não sei": banco digital pequeno, banco só PJ ou carteira; conta ou dívida no exterior (Nomad, Wise, Avenue); dívida no CPF do sócio usada na empresa; antecipação de recebíveis e maquininha; fornecedores e parceiros; impostos, folha e aluguel; fiado e combinado informal. Cada "tenho" abre o lançamento. Cada "não sei" vira lacuna marcada, e o plano mostra o aviso de plano sobre dados incompletos.
- Nenhuma fonte enxerga todas as dívidas. Fontes, da mais para a menos confiável: Registrada (extrato, cartão e crédito pelo Open Finance, boletos pelo DDA, simulados no protótipo), Documentada (nota ou boleto enviado pelo dono), Declarada (lançamento do dono). Selos no storytelling: Registrada, Documentada, Declarada, Só falada.
- Dívida com o governo: o dono quer que o agente "provoque" a pergunta, porque a dona pode esquecer ou nem saber. Se ela indica que tem, vai para as regras do edital da PGFN.

Outras
- Consulta periódica: o agente reconsulta as fontes antes de cada onda e de cada pagamento. No protótipo, avançar o tempo dispara uma nova consulta simulada.
- Consentimento: na POC vem do cadastro no portal. Em produção, conta conectada e consentimento para esta finalidade (LGPD).
- Dados de terceiro: do credor informal guarda-se só apelido, valor e data.
- O dono marca se a dívida é crítica (corta insumo essencial), e ela sobe para a camada 1.

## C. Decisões de 14/12/2026, em ordem

20:54. Multilíngue. O dono propôs: "se formos gastar muito esforço pra fazer o multilingua agora, podemos focar só no português por enquanto e deixar eles como fase futura". Fechou com "Fecho, vamos seguir." Resultado: português é o escopo declarado; inglês e espanhol ficam no código como experimental, fora da demo e dos slides.

21:37. Sobre quatro itens que o assistente sugeriu cortar: "1. Mantenho" (CNPJ). `regras_editais`: "Tendo a manter também na versão mínima". Cobertura: "Dá pra cortar e deixar pra versão futura, assumindo o tradeoff, o risco e como ele é mitigado" (revertido às 21:43). Integração de pagamento real e Asaas: "Não entendi onde entraria no nosso case" (Asaas cortado).

21:43. Cobertura reinstalada: "Acho ruim, sugiro voltar com o agente... Isso impacta o core do negócio que é ele justamente não esquecer divida alguma e com base nisso, conseguir fazer propostas...". Dívida com o governo: "Talvez valesse um alerta pra ir pra essas regras se a Dona Maria indicasse que tem dívida com o governo, mas o agente precisa 'provocar' essa dúvida, pq ela pode esquecer ou nem saber que tem." Pergunta aberta do dono: "Se o credor aceitar a proposta da Dona Maria (preciso entender onde ele faria isso também), como e onde ela paga? e qual prazo e forma de pagamento?"

21:51. Jornada do credor já definida: "O credor teria que se cadastrar no Serasa, inicialmente não cobrariamos um fee, mas depois descontariamos um fee do que ele recebesse... Por que você está me propondo outro caminho?" Risco: "o que impede do credor cobrar por fora pra não ser cobrado pelo Serasa? Isso é bem importante ter argumento, risco e o que fazer para mitigar (não necessariamente nessa entrega, afinal, ela será gratuita no início p/ que o credor venha para a Serasa)." Resposta registrada na SPEC, seção 13.

21:53. O dono notou que o assistente começou a se perder e pediu para abrir uma janela nova.

21:58 e 22:07. Meta de redução: "diminuir essas horas de trabalho em no minimo 4h, mas idealmente 6". Decisões sobre os itens propostos (a numeração é a da conversa):
1. "De acordo." Cobertura só no estágio 1. Fora: boletos simulados e o cruzamento "é a mesma dívida?".
2. "Discordo, mantenho." CNPJ fica.
3. "Discordo que pagamento deva ser fora de escopo, deve ter algo que simule o aceite da proposta ou a contraproposta e algo que simule o pagamento do devedor." Pagamento simulado entra. O aceite e a contraproposta já existem (credor simulado, e o dono aceita ou recusa a contraproposta).
4. "De acordo. A 'provocação' sobre dívidas do governo deve ser feita via item 1." Cobertura e `regras_editais` só com teste automático, sem nova rodada ao vivo; a provocação sobre dívida com o governo é parte da Cobertura.
5. "Deixa isso pro final." O refino de qualidade do Maestro e do Estrategista fica para o fim, se sobrar tempo.
6. "Discordo, é arteato [artefato] necessário." README completo.
7. "Precisa ficar claro dentro do artefato que o desafio pede." Documento de produto reaproveitando o storytelling, mas autônomo e com os 8 itens numerados.
8. Idem. Registro de IA como tabela, mas autônomo: ferramentas, prompts principais e correções do dono dentro dele.
9. Idem. Visão de escala montada da SPEC, mas autônoma, com segurança, privacidade e LGPD, qualidade, custo, observabilidade e riscos.
10. "Discordo, essa será minha base de treinamento." Roteiro falado completo dos slides 5 a 7.
11. "Concordo." Prints no lugar de gravação de reserva.
Regra do dono: "Mantenha o que você não concorda cortar. E, é imprescindível respeitar o que o case pede como artefato a ser enviado."

22:14. Confirmações: "Si, estão certo" (leitura dos itens 5 e 7 a 9). "Pagamento versão B, já que custa só 30min a mais": pagamento com "simular pagamento" e "simular não pagamento". "E aprovo a dívida com a união ao vivo": sem persona nova. Instrução: "seja cirúrgico para que no chat novo eu consiga continuar como se toda a conversa tivesse sido iniciada por ele, é inadmissível você perder definições (como a questão do pagamento) como já aconteceu, ou seja, tome muito cuidado."

22:23. Respostas aos três avisos do assistente: "1. Ok." (horas). "2. Precisa ter, já que a aplicação vai pro ar." O ajuste de cada proposta pela dona entra no app: construir, não rotular (o assistente havia recomendado rotular). "3. Tem que ajustar." Os textos do storytelling e dos slides que descrevem o que a POC não faz (boletos, foto e fala, idiomas, selos, antecipação, interruptor, números do exemplo) são ajustados para refletir o que existe. Instrução: "Siga com suas recomendações, exceto pelo pagamento. Gostaria de mostrar uma jornada completa, simulada, respeitando claro os requisitos do case." Recomendações adotadas: as 7 categorias da pergunta de completude, como dados. Exceção: o pagamento simulado deixa de ser só a entrada e passa a cobrir a jornada completa, com entrada e parcelas ao longo dos meses (a recomendação do assistente de cobrir só a entrada não foi adotada). A regra de efeito de "paga" sobre a reserva e o caixa do mês fica como proposta do assistente, a confirmar ao implementar.

Consequência de horas, que o dono ainda não resolveu: o escopo passou a somar de 15,5 a 18h para no máximo 13,5h disponíveis. Ver `docs/HANDOFF.md`, seção 5.

22:29. "Sigo sua recomendação." Sequência decidida para resolver o déficit de horas: (c) fazer primeiro os entregáveis que não dependem de código (README, documento de produto, Visão de escala, registro de IA) e depois as funcionalidades, na ordem de valor para a jornada; o que não ficar pronto vira "desenho" ou "fora da POC", declarado. As alavancas (a) pagamento com um botão "avançar o mês" e (b) ajuste da proposta só de entrada e parcelas ficam em reserva: só entram se o primeiro bloco de código mostrar que as estimativas estão baixas, e o dono é avisado na hora. O primeiro bloco de código é cronometrado para calibrar (d). Horas extras do dono (e) não foram oferecidas nem pedidas.

## D. Decisões anteriores a 14/12 à noite (resumo do assistente, sem hora exata)

- Dona Maria como fio da história. Pitch com 8 slides conforme o desafio; slides 1 a 3 prontos.
- Stack escolhida por mérito (Next.js, TypeScript, Vercel, GitHub). Dono: "Vá me falando o 'próximo passo' antes de rodá-lo". "Vamos passo a passo, quero que você mesmo conecte no que precisa. Quando for chave de API, me leve para a respectiva página com o passo a passo de como criar." "Pode criar o repositório sim. Não vou carregar creditos adicionais, já pago o Claude conta básica." Tudo grátis: Gemini e Groq.

## F. Decisões de 15/12/2026, em ordem

10:33. Correção da duplicidade de dívidas: "Pode sim publicar a correção." Slides: "Faça isso somente com base na versão final." Nada de prints nem edição dos slides até o dono declarar a versão final.

10:49 e 11:12. O dono pediu uma jornada de ponta a ponta para os três atores (Dona Maria, credor, Serasa): ver saldo pela Open Finance simulada, ver as dívidas, acrescentar receitas e dívidas, receber só 2 propostas didáticas, aceitar ou editar, o credor receber e aceitar ou contrapor, nova proposta se houver contraproposta, e pagar de dois jeitos, ambos simulados.

11:48. Respostas do dono aos seis pontos do plano:
1. Fundir o recorte da jornada de ponta a ponta com o lado da Dona Maria, realista, para que o próprio usuário atue como ela.
2. Modelo híbrido (código e modelo), e o coração da demo: o agente faz uma pergunta-chave sobre o objetivo antes de propor. "não precisa ser necessariamente uma só proposta, mas as propostas devem fazer sentido de acordo com o objetivo do usuário". Isto muda o padrão antigo "prazo primeiro" (seção A): ele só vale quando o dono não diz o objetivo ou escolhe "decide por mim". O objetivo nunca passa por cima de um prazo duro nem do limite de 80%.
3. Visão do credor como aba no mesmo app ("Gosto da sua recomendação").
4. Pagamento nos dois fluxos, com o mesmo percentual de taxa nos dois (rotulado HIPÓTESE) e dupla confirmação no pagamento por fora. Princípio do dono: "o usuário não ficar limitado em pagar dentro ou fora da Serasa, o importante é ele pagar para que toda a roda 'gire'". ATUALIZA a seção B (Pagamento, credor da rede), que dizia que receber dinheiro exige "pagamento pela plataforma": agora o devedor pode pagar por fora, e a plataforma se protege com a confirmação dos dois lados e a taxa cobrada do credor. Limite honesto: nenhuma trava técnica impede um acordo feito inteiramente fora do app.
5. Leitor simples por foto ou arquivo (OCR) para "absorver" a dívida, conectado ao retrato. Reabre o corte do leitor de boletos (seção C, 21:58). Ficou como "fator uau".
6. Painel fixo com números grandes e a interação do agente no chat, com o agente propositivo e abrindo a conversa. Aplicação responsiva e, se der, PWA (também "fator uau").
Sim à BrasilAPI.

11:52. Prioridade: "Comece com o que for imprescindível para o case, entendo que 1, 2, 3, 4 e 7. Itens 5 e 6 são parte do 'fator uau' e se a cota não permitir, dá pra deixar como próximos passos. Importante deixar no radar a atualização dos slides com base em tudo o que está sendo proposto." (A numeração é a da tabela de construção do assistente: 1 painel e retrato, 2 pergunta-chave e 2 propostas, 3 credor, 4 pagamento nos dois fluxos, 5 leitor, 6 PWA, 7 documentos, testes e evals.)

12:29. Sobre a interface: "Pra mim, a parte de UI/UX está horrível. Muito texto, muita carga cognitiva." No celular, tocar no número grande deve abrir "um bottom sheet explicativo, sintetizado, indo direto ao ponto, pouco texto, for dummies". No desktop, as abas (Retrato, Plano etc.) são "extremamente confusa e poluída": "Quero que as informações sejam dadas em doses homeopáticas DENTRO do chat de acordo com o que o contexto pede." O conteúdo do chat estava "desformatado, sem espaçamento", em linguagem natural e humana (menos IA). Pediu algo para simular as outras frentes "sem necessariamente ficar aberto", para dar mais espaço ao chat. E: "quero que o produto tenha fator UAU, seja lindo, com as melhores práticas de UX/UI de 2026 [...] vamos aos poucos ajustando."

12:42. "Vamos 'fechar' o lado devedor primeiro."

13:12. Sobre o ajuste da proposta: "Essa parte 'Ajustar cada proposta' ficou bem confusa. A Dona Maria deve ter a possibilidade de: 1. Escolher o valor total que pode pagar. 2. Pagar à vista este valor. 3. Pagar parcelado este valor (quero que me sugira o 'como' dentro da nossa proposta). O 'Conferir Limite e Faixa' acho desnecessário. O valor proposto deve ser herdado nos steps seguintes!" (Na primeira versão da mensagem, o item 1 era "Pagar à vista, mas propondo outro valor.")

Registro do assistente (não são palavras do dono): o 12:29 virou a tela de conversa no centro, os três números com gaveta e o "Simular outro lado" (o credor, a roda da Serasa e o tempo ficam fora da tela principal). O 13:12 virou o editor da proposta: uma escolha por dívida (quanto paga no total, à vista ou parcelado, com até 3 jeitos de parcelar calculados pelo código), sem o botão Conferir. A checagem do limite continua, como uma linha ao vivo. O rótulo "aceite provável / será analisada" (seção B, "Proposta e aprovação") só aparecia no botão Conferir e deixou de ser mostrado antes do envio; a resposta do credor continua vindo depois de enviar. Se o dono quiser o rótulo de volta, é pedir. O valor que a dona escolhe segue como "Você ofereceu", na resposta do credor e no pagamento. Detalhes e premissas em `docs/INFERENCIAS.md`, M14 a M20.

14:17. Quatro pedidos. (1) "Os 'big numbers' deve ter alguma setinha indicativa que se clicar, abre algo." (2) A frase "Neste mês só há uma forma de pagar. Os valores são conta do código. Nada foi enviado ainda" não foi entendida e deveria ser melhorada. (3) "As contas que não vierem via 'Open Finance', dá pra criar um agente via tool que varre o e-mail e traz a conta de consumo para o chat, além da possibilidade da pessoa enviar uma foto para leitura via OCR. As duas não precisa ser simulado, dá pra ser 'real'. O que acha?" Ao clicar em "Conectar minhas contas", o agente deve deixar claro tudo o que será puxado pelo Open Finance e, depois do resultado, oferecer o upload do que a pessoa tiver (caderno, boleto etc.) e a varredura do e-mail para as contas do mês. "Tudo isso pode ser simulado para enriquecer a ideia, a construção de fato não precisa existir, desde que os requisitos mínimos do case estejam satisfeitos, caso contrário, é uma oportunidade." (4) Como as contas viriam do Open Finance, do e-mail e do upload, só a Enel e o Banco não fazem sentido: enriquecer, e cada conta deve ter um cartão da origem dela. A dinâmica da proposta por conta e as restrições continuam.

14:40. Resposta do dono às duas perguntas do assistente: escopo "Os três" (origem e mais contas, e-mail varrido pelo agente com IA, foto ou boleto de exemplo) e foto "Não, exemplo simulado" (a leitura real da imagem fica como próximo passo).

Registro do assistente (não são palavras do dono): o 14:17 virou a seta nos três números e a frase "Pelo seu caixa deste mês, só existe um jeito de pagar. Os valores são calculados, não chutados, e já cabem no seu limite. Nada foi enviado ainda." O 14:17 (3 e 4) virou: abertura do agente com a lista do que vai puxar; resposta do "Conectar" com a lista do que puxou; três buscas opcionais (e-mail, foto do caderno, foto de um boleto, as duas últimas de exemplo) e "continuar"; e-mail lido por modelo sobre 7 e-mails sintéticos, com o código conferindo cada valor e cada data contra o texto, tirando o que já estava na lista, barrando instrução escondida antes de o modelo ver o texto e só pondo as contas no caso depois do "Adicionar" da dona; cartão de origem em cada conta (Open Finance, boleto no banco, e-mail, foto) com a linha de detalhe e o selo "fonte registrada" ou "lida de um documento". A Dona Maria passa a ter até 9 contas, R$ 8.991,30. Por que simulado: o case só aceita dado público, fictício ou sintético, e ler a caixa de e-mail de verdade exigiria consentimento do Google e dado real, que o avaliador não teria. Detalhes e premissas em `docs/INFERENCIAS.md`, seção O.

Registro do assistente (não são palavras do dono): a jornada foi construída na branch `jornada-15dez`, fora da `main`. A lista do que muda nos slides e nos documentos está em `docs/ATUALIZACAO_SLIDES_E_DOCS.md`.

## E. Decisões em aberto

Ver `docs/SPEC.md`, seção 16, e `docs/HANDOFF.md`, seção 4.
