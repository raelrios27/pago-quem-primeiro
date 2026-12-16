# Pago quem primeiro?

A **Meza** é um agente de IA que ajuda o dono de uma ME ou EPP com várias dívidas a decidir por onde começar. O nome vem da mesa de negociação: ela fica no meio, entre a dona e os credores. A Meza lê o que a dona diz, um extrato simulado, e-mails e fotos de documentos sintéticos, calcula quanto cabe no caixa, monta o plano de pagamento e, com aprovação da dona, propõe a cada credor. Nada é enviado de verdade e nenhum dinheiro se move.

Desafio técnico "PM Tech Specialist, IA" (Serasa PME). Dor escolhida: cobrança, lado devedor.

- **App no ar:** https://pago-quem-primeiro.vercel.app
- **Repositório:** https://github.com/raelrios27/pago-quem-primeiro (deploy automático na Vercel a cada push em `main`)

> **Dados:** só dados sintéticos, públicos ou fictícios. A Dona Maria (confeitaria), a Marina (salão) e a Renata (oficina) são personagens inventadas. O extrato bancário, o credor e o pagamento são simulados e aparecem marcados assim na tela.

## Personas sintéticas

Três personas inventadas ilustram e testam o plano. Elas **não provam a dor**: não falei com donos de PME.

| Persona | Negócio | O que pesa | Papel |
|---|---|---|---|
| Dona Maria | Confeitaria, ME | Luz com corte em 28/12, banco (cheque especial) a 14% ao mês, fiado do Sr. João, e mais contas no e-mail e no caderno | Fio da demonstração: é quem a pessoa que usa o app representa |
| Marina | Salão, ME | Distribuidora de cosméticos que suspende a entrega (item crítico), banco, luz | Perfil de teste |
| Renata | Oficina, EPP | DAS em atraso com exclusão do Simples em 30/12, banco, fornecedor de peças | Perfil de teste |

Os 20 cenários de teste são as 3 personas mais 17 variações geradas por semente (`src/fixtures/`). O plano foi comparado, em cada persona, com o que um leigo faria ("pagar a maior dívida primeiro" e "pagar quem mais cobra primeiro"), com o mesmo limite de caixa (custo = juros do mês seguinte sobre o saldo em aberto):

| Persona | Limite do mês | Plano | Maior dívida primeiro | Quem mais cobra primeiro |
|---|---|---|---|---|
| Dona Maria | R$ 3.000 | R$ 308,00 | R$ 176,00 (perde o corte de luz) | R$ 176,00 (perde o corte de luz) |
| Marina | R$ 2.160 | R$ 117,80 | R$ 125,76 (perde o fornecedor crítico) | R$ 117,80 |
| Renata | R$ 3.600 | R$ 231,20 | R$ 200,96 (perde o Simples) | R$ 200,96 (perde o Simples) |

**Data crítica** é a data em que algo acontece se a dona não pagar: o corte da luz (na tela, "Sensível a corte"), a exclusão do Simples ou o fim do prazo de adesão ao edital de transação da União ("Limite de adesão", com link para o edital oficial da PGFN). O código decide o plano pela data; o rótulo só muda o que a dona lê.

O plano cumpre a data crítica ou o item crítico nas 3. Na Dona Maria e na Renata ele paga **mais** juros no mês, porque as regras simples deixam de pagar o que tem data crítica. É uma troca deliberada, não uma vitória de custo. Reproduza com `npx vitest run tests/avaliacao.test.ts --reporter=verbose` (o teste T3 imprime uma linha por cenário). Na conta, dívida sem taxa informada segue a regra: banco usa a média do Banco Central como estimativa, e o fiado e as demais ficam sem juros estimados (a tela avisa). Por isso o juro do mês da Dona Maria é R$ 308,00.

## Como funciona

A tela é um chat no centro, três números no topo (**Você deve**, **Caixa livre**, **Pode usar**; tocar abre uma gaveta curta) e o botão **Simular outro lado** (Credor, Serasa, Tempo). Quem usa a demonstração faz o papel da Dona Maria; no "outro lado", faz o papel do credor. Enquanto trabalha, a Meza mostra um passo a passo: cada passo vem de um evento real do servidor, montado por código, sem gastar modelo.

1. **Conectar e levantar as dívidas.** A Meza propõe conectar as contas (Open Finance simulada) e depois oferece completar a lista: procurar no e-mail (7 e-mails sintéticos, 4 cobranças novas; um e-mail golpe que manda "ignorar as regras" é barrado), anexar a foto de um caderno ou um boleto em PDF (documentos sintéticos), ou adicionar à mão. Nada entra sem a confirmação da dona, que corrige qualquer campo. Quando um valor não dá para ler, a Meza pergunta, não inventa. O modelo lê e o código confere cada valor e cada data contra o texto.
2. **Dois grupos de dívida.** "Negocio pela Serasa" (credor parceiro: recebe proposta) e "Fora da Serasa" (a Meza **não manda proposta** a esses credores: a dona paga direto, no tempo dela). O caixa dessas dívidas fica guardado no plano.
3. **Pergunta-chave.** Por onde começar: **Evitar cortes primeiro**, **Menos credores**, **Parar o acúmulo de juros** ou "O que sugere?". O código calcula os três cenários (prazo primeiro, menor custo total, menos credores) e mostra **uma proposta**, a da linha escolhida, com o porquê em linguagem simples. O objetivo nunca passa por cima de uma data crítica nem do limite do mês.
4. **Aprovar.** "Mudar" em cada dívida abre o valor total, à vista ou parcelado, entrada e parcelas (até 3 jeitos calculados pelo código). Ao mudar uma dívida, as seguintes são refeitas na hora. Só sai o que cabe no limite do mês, mesmo que todos os credores aceitem. Tudo que envia ou paga pede um clique de confirmação, também quando o pedido vem em texto livre no chat.
5. **Depois do envio.** Os credores respondem depois, não na hora: "Ver se alguém respondeu", "Ver acordos" (dá para cancelar uma ou mais propostas, e o limite volta) e "O que está comprometido". Em "Simular outro lado", quem usa a demonstração escolhe se o credor aceita, recusa ou contrapõe (a parcela é conta de código e nunca paga menos que a dívida). A contraproposta volta à dona como oferta nova.
6. **Pagar, de dois jeitos (simulado).** Pela conta digital Serasa, a plataforma divide na hora (líquido ao credor, taxa à plataforma) e o Guardião confere o favorecido (G12). Por fora, direto ao credor: a dona pergunta no chat (por exemplo, "como pago o gás?") e a Meza mostra um boleto de exemplo (PDF) e o Pix (chave e copia e cola); a dona diz "Já paguei" e a Meza confere o extrato simulado e dá baixa. A taxa é a mesma nos dois jeitos (HIPÓTESE de 10%, não é taxa real).
7. **Avançar o mês.** Recomeça o processo (reconecta, refaz o caixa, mostra o que vence) sem apagar a conversa. O código refaz o plano do mês seguinte, sem chamar o modelo, já descontando as parcelas em curso.

**Regra de ouro:** o código faz toda conta e toda decisão com dinheiro. O modelo só lê texto, escolhe prazo e piso de entrada dentro do que o código permite, interpreta pedidos em texto livre, explica e redige. Um validador em código (o Guardião) confere cada saída antes de ela chegar à dona.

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
| Leitura de e-mail, foto de caderno e boleto em PDF | **Simulada** sobre documentos sintéticos. O modelo lê, o código descarta qualquer valor, data ou CNPJ que não esteja no texto. Sem modelo, o código lê o que tem forma fixa e a tela avisa "Leitura por regras". OCR de imagem real: fora desta versão |
| Cancelamento de propostas | **Simulado**: marca as propostas como canceladas e devolve o limite. Em produção, exigiria cancelamento idempotente na fila do credor |
| Pagar direto ao credor (boleto, Pix, "Já paguei") | **Simulado**: o boleto é um PDF de exemplo, o Pix é de exemplo e a baixa vem do extrato simulado. Nada é pago |
| Credor (aceita, recusa ou contrapõe) | **Simulado**. A resposta inicial vem de faixas fixas do código; em "Simular outro lado" (Credor) quem usa a demonstração escolhe a resposta. O modelo só escreve o texto. O cadastro do credor é um clique, sem senha |
| Envio da proposta | **Simulado**. Nada sai e nenhum dinheiro se move |
| Cobertura (pergunta de completude, 7 categorias) | Construída, em código. Dívida com a União digitada pela dona; o detalhe na PGFN **não** é lido |
| Regras do edital da PGFN (`regras_editais`) | Versão mínima: texto público estático, com fonte. A data crítica vem do código, não do modelo |
| Ajuste de cada proposta | Construído: a dona escolhe entrada e parcelas; a parcela é conta de código. Mostra se cabe no limite e "aceite provável" ou "será analisada" |
| Pagamento (aguardando pagamento, pago ou não pago, avançar o mês, queda do acordo e plano refeito) | **Simulado** de ponta a ponta. Nenhum dinheiro se move |
| Pagamento pela conta Serasa e por fora, com taxa, confirmação dos dois lados e a "roda" | **Simulado**. O percentual da taxa é HIPÓTESE de demonstração |
| CNPJ do credor e conferência do favorecido | CNPJs de exemplo **sintéticos**, gerados pelo código (não existem na Receita). A consulta ao vivo à BrasilAPI roda quando a dona **lança uma conta na mão com CNPJ**: preenche o nome do credor (se ela não digitou), a situação cadastral e o tipo pela atividade (instituição financeira vira banco). Também roda no painel do credor, em "Simular outro lado". Tem tempo limite de 6 s e plano B: se falhar, a conta entra igual, sem conferência. Lê só razão social, situação, atividade e cidade, e omite o nome de empresa individual. Ainda não foi provada ao vivo pelo assistente (o ambiente dele bloqueia o domínio): a primeira prova é no app publicado, digitando o CNPJ de uma empresa real |
| Trilha de decisão | Construída: cada passo, ferramenta, origem do dado e bloqueio do Guardião |
| Testes de qualidade com modelo real | Feitos para os testes 4, 5 e 6 (resultados em `docs/EVALS.md`) |

Fora desta versão: o início das parcelas escolhido pela dona (a primeira parcela vence sempre no mês seguinte), a leitura real da dívida na PGFN, o OCR de imagem real (a leitura de foto e PDF é simulada sobre documentos sintéticos), o aviso à dona por e-mail e push quando o credor responde (só desenho, em `docs/SPEC.md`, seção 17), o app instalável (PWA) e o cruzamento "é a mesma dívida?". O estado exato de construção e o que ficou fora da POC estão em `docs/SPEC.md`, seções 15 e 17.

Escopo de idioma: **português**. O código tem trechos para inglês e espanhol, mas não foram validados e ficam fora da demo.

## Como rodar

Requisitos: Node 20 ou superior (testado com Node 22) e npm.

```bash
git clone https://github.com/raelrios27/pago-quem-primeiro
cd pago-quem-primeiro
npm install
npm test            # 588 testes em 25 arquivos, sem rede, com modelo falso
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
| Banco Central, séries SGS 25444 (capital de giro PJ, % ao mês) e 20727 (cheque especial PJ, % ao ano) | Ferramenta `taxa_mercado`, só para **dívida de banco**: (1) compara a taxa informada com a média de mercado (aparece em "Ver os números" do plano); (2) se o banco não traz taxa, a média entra como estimativa sinalizada (HIPÓTESE). Fiado, serviço, imposto e fornecedor sem taxa **não** ganham taxa de mercado: seus juros desconhecidos ficam fora da conta, e a tela diz isso | Pública, real, sem chave |
| BrasilAPI, `GET /api/cnpj/v1/<cnpj>` | Conta lançada na mão com CNPJ (nome, situação cadastral e tipo do credor) e cadastro do credor em "Simular outro lado" | Pública, real, sem chave, com tempo limite de 6 s e plano B (HIPÓTESE sobre os campos da resposta, a confirmar no primeiro teste ao vivo) |
| Gemini (API compatível com OpenAI, `generativelanguage.googleapis.com/v1beta/openai`) | Agentes Maestro, Estrategista, Leitor e Redator, com tool calling | Real, plano grátis |
| Groq (`api.groq.com/openai/v1`) | Reserva dos mesmos agentes | Real, plano grátis |

A URL do Banco Central é `https://api.bcb.gov.br/dados/serie/bcdata.sgs.<série>/dados/ultimos/1?formato=json`. Se ela falhar, o app usa a última taxa salva em `src/dados/taxas.ts` (lida em 14/12/2026, referência de outubro de 2026) e a tela avisa.

### Rotas do app

| Rota | O que faz |
|---|---|
| `POST /api/turn` | Um turno de conversa. Recebe `{ estado, mensagem }` e devolve eventos em SSE |
| `POST /api/acao` | Botões: `conectar`, `ler_email` e `ler_anexo` (exemplos `caderno` e `boleto_pdf`; leitura simulada de documentos sintéticos, o modelo lê e o código confere; sem modelo, o código lê o que tem forma fixa), `adicionar_conta` (conta na mão, ou completar uma que o agente não conseguiu ler; com `recorrente` opcional; com CNPJ, consulta a BrasilAPI e preenche nome, situação e tipo do credor), `abrir_anexar` e `abrir_conta_manual` (só abrem tela no aparelho, o servidor recusa), `confirmar_importacao`, `descartar_importacao`, `fechar_levantamento`, `editar_caixa`, `adicionar_receita`, `objetivo`, `cobertura`, `conferir_ajuste`, `simular_pagamento_direto` (dívida de credor fora da Serasa: simula um Pix de exemplo e dá baixa pelo extrato simulado), `convite` (liga ou desliga o convite do credor fora da base), `aprovar` (um dos três cenários, com ajustes opcionais: por dívida, `totalReais`, `entradaReais` e `parcelas`), `contraproposta` (aceitar ou recusar), `credor_responde`, `nova_proposta`, `consultar_cnpj`, `fechar_acordos`, `pagamento` (pago ou não pago, pela conta Serasa ou por fora), `credor_confirma`, `avancar_mes`, `voltar_ao_plano`. As ações que não usam modelo funcionam mesmo sem chave de modelo |
| `GET /api/saude` | Mostra os provedores configurados e se os modelos existem na conta. Com `?token=`, roda uma sonda que gasta cota |
| `GET /api/evals?teste=4\|5\|6&token=` | Roda os testes de qualidade com modelo real, um por chamada |

## Arquitetura

```
Dono (chat em português, botões de aprovar)
  |
UI Next.js: chat com cartões e botões | 3 números no topo | Simular outro lado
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
| Streaming por SSE (`agent_start`, `tool_call`, `tool_result`, `guard`, `text`, `plan`, `done`) | A tela mostra o orquestrador e os subagentes trabalhando e alimenta a Trilha (o registro de cada passo, aberto pela gaveta do app) |
| Tudo grátis (Gemini e Groq, sem crédito de API) | Decisão do projeto. O custo disso é cota limitada e uso de dados pelo plano grátis do Google, aceitável só porque os dados são sintéticos |
| Uma rodada por credor: a proposta e, no máximo, uma contraproposta | Recorte da POC. Negociação em várias rodadas fica para depois |

Parâmetros de desenho que são **hipótese**, sem base pública: só 80% do caixa livre é comprometível, e os limites de parcelas por taxa do G9 (taxa de 5% ao mês ou mais, no máximo 6 parcelas; de 2% a menos de 5%, 12; abaixo disso, 24). As faixas do credor simulado também são hipótese e nunca aparecem na tela.

## Segurança, tratamento de erros e limites da IA

Princípio: **o modelo propõe, o código dispõe.** O modelo nunca calcula dinheiro, nunca decide sozinho o que sai e nunca age fora de uma lista fechada de ferramentas. Tudo abaixo está no código e tem teste.

### 1. O que a IA pode e não pode fazer

| Pode | Não pode (e quem barra) |
|---|---|
| Ler texto (e-mail, caderno, boleto) e propor dívidas, que a dona confere | Inventar valor, data ou CNPJ: o código descarta o que não está no texto (G8) |
| Escolher prazo e piso de entrada **dentro** do que o código calcula | Passar do limite do mês nem ordenar contra a data crítica (G1, G2) |
| Explicar o plano em linguagem simples | Escrever número sem origem em ferramenta (G3), promessa (G4) ou "sem juros" com taxa desconhecida (G11) |
| Chamar **5 ferramentas** (`chamar_leitor`, `ler_caixa`, `chamar_estrategista`, `executar_acao`, `perguntar_dono`) e **24 ações** fixas | Chamar qualquer outra coisa: ferramenta ou ação fora da lista falha na validação |
| Pedir uma ação pelo chat (enviar, pagar, cancelar) | Executá-la: vira um **botão de confirmar**, e só o clique da dona executa (G6) |
| Ler texto de e-mail ou de credor | Obedecer a esse texto: ele entra como dado, em delimitadores (G5). O e-mail golpe do teste é barrado |

### 2. Regras do Guardião (código, sem modelo)

Vivem em `src/core/guardian.ts` (G3, G4, G5, G10, G11), `src/core/wave.ts` e `src/core/cenarios.ts` (limite e data crítica), `src/core/cnpj.ts` (G12), `src/agent/acoes.ts` (G1, G6, G7, G12 na aprovação e no pagamento), `src/agent/leitor.ts` e `src/agent/estrategista.ts` (G8, G9).

| Regra | O que barra |
|---|---|
| G1 | A soma das ofertas abertas passar do limite, mesmo que todos aceitem |
| G2 | Data crítica não vir primeiro. Se ele não cabe sozinho no caixa, o plano é declarado impossível |
| G3 | Número no texto sem origem em uma ferramenta |
| G4 | Promessa ("garanto", "vai aceitar", "desconto garantido") |
| G5 | Texto de terceiro tratado como instrução. Ele entra como dado, dentro de delimitadores |
| G6 | Qualquer envio ou pagamento sem aprovação da dona. Toda ação é simulada |
| G7 | Dado individual do devedor indo a um credor sem autorização. Do credor informal guarda-se só apelido, valor e data |
| G8 | Dado faltante inventado. O agente pergunta ou marca estimativa |
| G9 | Prazo longo demais para a taxa (5% ao mês ou mais: até 6 parcelas; de 2% a menos de 5%: 12; abaixo disso: 24). O código reduz e registra na trilha |
| G10 | Nome interno de campo na resposta à dona |
| G11 | Afirmar "sem juros" quando a taxa é desconhecida |
| G12 | Pagamento a quem não é o credor de origem da dívida. Compara o CNPJ do boleto ou Pix com o do credor. Um "boleto adulterado" de demonstração é barrado e nada é pago |

### 3. Segurança das APIs e dos segredos

- **Limite de uso:** 40 requisições por IP a cada 10 minutos (`429` com `retry-after`), em memória. Em produção, na borda, com chave por usuário.
- **Entrada:** corpo de até 120 KB (`413`), JSON ilegível (`400`), estado e ação validados por esquema zod (`400`/`estado_invalido`), mensagem de até 4000 caracteres, valores com teto, listas com tamanho máximo.
- **Segredos:** as chaves dos modelos e o `ADMIN_TOKEN` ficam só no servidor, nunca vão ao navegador nem ao repositório (`.env*` no `.gitignore`; uma busca por padrões de chave nos arquivos versionados não achou nenhuma).
- **Rotas que gastam cota:** `/api/evals` e a sonda de `/api/saude` exigem `ADMIN_TOKEN`, comparado em tempo constante.
- **Dados:** só sintéticos, públicos ou fictícios. Nenhum campo de senha. Faixa permanente "Protótipo do case, não é um produto Serasa". Sem logo oficial.
- **Trilha:** cada passo do agente fica registrado (ferramenta, argumentos, origem do dado: real, simulada ou salva, e o que o Guardião barrou).

### 4. Tratamento de erros

| Falha | O que acontece |
|---|---|
| Modelo lento (mais de 45 s) ou fora do ar | Cai para o próximo modelo e provedor da rota (Gemini, depois Groq). Se todos falham, a tela diz "os modelos de IA não responderam agora. Nada foi enviado a ninguém. Tente de novo em um minuto" e o estado do caso é mantido |
| Limite de uso do provedor (`429`) | Espera o tempo pedido (com teto de 10 min) e troca de modelo |
| Sem nenhuma chave de modelo | O app sobe. As ações que não usam modelo (aprovar, pagar, avançar o mês, editar caixa) seguem funcionando. A leitura de e-mail e caderno cai em "Leitura por regras" e avisa |
| Saída do modelo fora do formato | Validada por esquema e refeita **uma** vez. Se falha de novo: o Estrategista devolve erro ao Maestro (o plano e o texto saem do código) e o Leitor cai em "Leitura por regras" |
| Texto do modelo que contradiz o plano ou fura uma regra | Reescrita uma vez; se persistir, **modo seguro**: o plano e a explicação saem do código |
| Maestro sem concluir em 6 passos | Para, registra `limite_de_passos` e entra em modo seguro |
| Banco Central fora do ar ou lento (8 s) | Usa a taxa salva (referência 10/2026) e **avisa na tela** que não é a taxa do dia |
| BrasilAPI fora do ar (6 s), CNPJ que a Receita não conhece ou CNPJ de exemplo | A consulta falha com aviso. A conta lançada entra igual, marcada "CNPJ não conferido na Receita", sem inventar razão social. Sem nome digitado e sem resposta, a conta é recusada e pede o nome. Situação cadastral que não é ativa gera aviso antes de pagar |
| Estado do caso adulterado ou inválido | Recusado pelo esquema com mensagem para começar um novo caso |
| Ação recusada pelo código (por exemplo, pagamento ao CNPJ errado) | Mensagem em linguagem simples, nada executado, botões com o próximo passo |

Erros internos nunca mostram detalhe técnico à dona: ela vê "Algo deu errado do nosso lado. Nada foi enviado a ninguém."

### 5. O que mudaria em produção

Consentimento revogável e RIPD (LGPD), contrato com os provedores de modelo sem retenção nem treino, mascarar CNPJ e nomes antes do modelo, cofre de segredos, estado do caso no servidor (hoje vive no cliente), limite de uso na borda com chave por usuário, avaliação a cada troca de modelo, revisão humana por amostra e log estruturado sem dado pessoal. O desenho está em `docs/SPEC.md` e na visão de escala.

## Testes

- **Código, sem rede:** `npm test` roda 588 testes em 25 arquivos. Eles cobrem o cálculo (5 casos feitos à mão), as invariantes em 20 cenários, a comparação do plano contra "pagar a maior dívida primeiro" e "pagar quem mais cobra primeiro" (também por persona), o Guardião (G1 a G12), o laço do agente com modelo falso, a troca de provedor, as rotas, a jornada nova (retrato, objetivo, caixa com histórico), o lado do credor, o pagamento nos dois fluxos e a consulta de CNPJ com respostas simuladas.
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
