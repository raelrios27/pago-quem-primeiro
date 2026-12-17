# Pago quem primeiro?

**Meza, um agente de IA que organiza as dívidas da PME.**

A Dona Maria tem 6 dívidas e um caixa que cobre só uma parte. Por onde começar? A Meza lê as dívidas, calcula o que cabe no caixa, monta o plano e, com a aprovação da dona, propõe a cada credor. O nome vem da mesa de negociação: a Meza fica no meio, entre a dona e os credores.

- **Teste agora:** https://pago-quem-primeiro.vercel.app
- **Código:** https://github.com/raelrios27/pago-quem-primeiro (deploy automático na Vercel a cada push em `main`)
- **Para quem:** donos de ME e EPP (microempresa e empresa de pequeno porte, não MEI) com 3 ou mais contas em atraso. Dor escolhida: cobrança, lado devedor.
- **Qualidade:** no ar e com 588 testes automáticos, sem rede.
- **Contexto:** protótipo do desafio técnico "PM Tech Specialist, IA" (Serasa PME), não é um produto Serasa.

> **Só dados sintéticos, públicos ou fictícios.** A Dona Maria (confeitaria), a Marina (salão) e a Renata (oficina) são personagens inventadas. Nada é enviado de verdade e nenhum dinheiro se move. O que é simulado aparece marcado assim na tela.

**Neste arquivo:** [A ideia](#a-ideia-em-uma-frase) · [Real e simulado](#o-que-é-real-e-o-que-é-simulado) · [Experimente](#experimente-em-3-minutos) · [Como funciona](#como-funciona-8-passos) · [Personas](#personas-sintéticas) · [Construção](#como-a-meza-é-construída) · [Como rodar](#como-rodar) · [APIs](#apis-usadas) · [Decisões técnicas](#decisões-técnicas) · [Segurança](#segurança-erros-e-limites-da-ia) · [Testes](#testes) · [Limites](#limites-conhecidos)

## A ideia em uma frase

**A IA lê e escolhe. O código calcula e barra. A dona aprova.**

| Quem | O que faz |
|---|---|
| **IA** (modelo) | Lê o texto (e-mail, caderno, boleto), escolhe prazo e entrada dentro do que o código permite, explica e redige |
| **Código** | Faz toda conta e toda decisão com dinheiro. O Guardião barra o que não pode sair |
| **Dona** | Aprova cada envio e cada pagamento, com um clique |

Por quê: a conta tem resposta certa, e modelo errando uma parcela é erro de dinheiro.

## O que é real e o que é simulado

- **IA real:** Gemini (principal) e Groq (reserva).
- **API real:** taxa de mercado do Banco Central e consulta de CNPJ na BrasilAPI.
- **Código próprio, testado:** caixa, juros, parcelas, ordem de pagamento, cenários, Guardião e Trilha.
- **Simulado e marcado na tela:** banco e extrato (Open Finance), e-mail, caderno e boleto (documentos sintéticos), credor, envio da proposta e pagamento.

**O que o protótipo prova:** que o plano cabe no caixa.
**O que ele não prova:** a dor (não falei com donos de PME) e a aceitação dos credores. Só um piloto com credores reais prova.

<details>
<summary><strong>Tabela completa: parte por parte</strong></summary>

Legenda da coluna Tipo: **Código** é lógica própria, testada. **Modelo** é IA com modelo real. **API real** é serviço externo de verdade. **Simulado** é de mentira e aparece marcado assim na tela.

| Parte | Tipo | Detalhe |
|---|---|---|
| Cálculo de caixa livre, limite do mês, juros, parcelas, ordem em camadas, três cenários | Código | Código próprio, testado |
| Guardião (12 regras) | Código | Código próprio, testado. Lista na seção de [segurança](#segurança-erros-e-limites-da-ia). Uma delas: o favorecido do pagamento tem de ser o CNPJ do credor de origem |
| Maestro, Leitor, Estrategista e Redator | Modelo | Construídos, com modelo real |
| Taxa de mercado | API real | Banco Central (SGS), com última taxa salva como plano B, avisada na tela |
| Retrato (saldo nas contas, dívidas com vencimento e atraso) | Simulado | Conexão bancária de exemplo, no formato da Open Finance. A data da demonstração é fixa (15/12/2026) |
| Extrato bancário (modo conversa por texto) | Simulado | No formato da Open Finance |
| Caixa editável com histórico, receita extra, dívida acrescentada | Código | Tudo que a dona declara fica marcado como "dita por você" |
| Pergunta-chave sobre o objetivo e a proposta da linha escolhida | Código e modelo | O código escolhe o cenário e escreve o porquê; o modelo só escolhe prazo e piso de entrada e explica |
| Leitura de e-mail, foto de caderno e boleto em PDF | Simulado | Sobre documentos sintéticos. O modelo lê, o código descarta qualquer valor, data ou CNPJ que não esteja no texto. Sem modelo, o código lê o que tem forma fixa e a tela avisa "Leitura por regras". OCR de imagem real: fora desta versão |
| Cobertura (pergunta de completude, 7 categorias) | Código | Dívida com a União digitada pela dona; o detalhe na PGFN **não** é lido |
| Regras do edital da PGFN (`regras_editais`) | Código | Versão mínima: texto público estático, com fonte. A data crítica vem do código, não do modelo |
| Ajuste de cada proposta | Código | A dona escolhe entrada e parcelas; a parcela é conta de código. Mostra se cabe no limite e "aceite provável" ou "será analisada" |
| Envio da proposta | Simulado | Nada sai e nenhum dinheiro se move |
| Credor (aceita, recusa ou contrapõe) | Simulado | A resposta inicial vem de faixas fixas do código; em "Simular outro lado" (Credor) quem usa a demonstração escolhe a resposta. O modelo só escreve o texto. O cadastro do credor é um clique, sem senha |
| Cancelamento de propostas | Simulado | Marca as propostas como canceladas e devolve o limite. Em produção, exigiria cancelamento idempotente na fila do credor |
| Pagar direto ao credor (boleto, Pix, "Já paguei") | Simulado | O boleto é um PDF de exemplo, o Pix é de exemplo e a baixa vem do extrato simulado. Nada é pago |
| Pagamento (aguardando pagamento, pago ou não pago, avançar o mês, queda do acordo e plano refeito) | Simulado | De ponta a ponta. Nenhum dinheiro se move |
| Pagamento pela conta Serasa e por fora, com taxa, confirmação dos dois lados e a "roda" | Simulado | O percentual da taxa é HIPÓTESE de demonstração |
| CNPJ do credor e conferência do favorecido | Simulado | CNPJs de exemplo **sintéticos**, gerados pelo código (não existem na Receita) |
| Consulta de CNPJ na BrasilAPI | API real | Roda quando a dona **lança uma conta na mão com CNPJ** e no painel do credor, em "Simular outro lado". Preenche o nome do credor (se ela não digitou), a situação cadastral e o tipo pela atividade (instituição financeira vira banco). Tempo limite de 6 s e plano B: se falhar, a conta entra igual, sem conferência. Lê só razão social, situação, atividade e cidade, e omite o nome de empresa individual. Testada com resposta simulada; a prova ao vivo é no app publicado, digitando o CNPJ de uma empresa real |
| Trilha de decisão | Código | Cada passo, ferramenta, origem do dado e bloqueio do Guardião |
| Testes de qualidade com modelo real | Feitos | Testes 4, 5 e 6 (resultados em `docs/EVALS.md`) |

</details>

## Experimente em 3 minutos

Você faz o papel da **Dona Maria**. Tudo é simulado.

1. **Conecte** as contas, quando a Meza propuser (Open Finance simulada).
2. **Complete a lista:** procure no e-mail, anexe o caderno ou o boleto em PDF, ou adicione uma dívida à mão. Nada entra sem a sua confirmação.
3. **Escolha por onde começar**, por exemplo **Evitar cortes primeiro**. A Meza mostra uma proposta e explica o porquê.
4. **Ajuste e aprove:** em **Mudar**, altere entrada e parcelas de uma dívida. Aprove com um clique.
5. **Veja a resposta do credor** em **Ver se alguém respondeu**. Para controlar o credor, abra **Simular outro lado**.
6. **Pague direto ao credor:** pergunte no chat "como pago o gás?". Esse cartão só abre por texto livre, não há botão.

## Como funciona: 8 passos

**Das dívidas ao acordo quitado.** Em cada passo, a IA lê e escolhe, o código calcula e barra, a dona aprova.

1. **Conecta.** Lê o banco (Open Finance simulada). Nada é consultado sem o OK da dona.
2. **Acha as dívidas.** Procura no e-mail (7 e-mails sintéticos, 4 cobranças novas) e mostra o que deve e quando a luz é cortada. Um e-mail golpe que manda "ignorar as regras" é barrado.
3. **Lê o caderno e o boleto.** A IA lê a foto ou o PDF (documentos sintéticos). O código confere cada valor e cada data contra o texto. A dona confirma e corrige qualquer campo. Se um valor não dá para ler, a Meza pergunta, não inventa.
4. **Fecha a lista.** Separa quem recebe proposta ("Negocio pela Serasa") de quem fica de fora ("Fora da Serasa": a dona paga direto, no tempo dela). A dona escolhe o objetivo: **Evitar cortes primeiro**, **Menos credores**, **Parar o acúmulo de juros** ou "O que sugere?".
5. **Monta o plano.** O código calcula três cenários (prazo primeiro, menor custo total, menos credores). A IA escolhe prazo e entrada. A Meza mostra uma proposta, a da linha escolhida, com o porquê em linguagem simples. O objetivo nunca passa por cima de uma data crítica nem do limite do mês.
6. **Envia ao credor.** A dona ajusta cada proposta (entrada e parcelas) e aprova com um clique. A IA redige. Só sai o que cabe no limite do mês. O credor responde depois (simulado): aceita, recusa ou contrapõe.
7. **Paga.** A dona escolhe por onde pagar: pela conta digital Serasa ou direto ao credor (boleto de exemplo e Pix). Nenhum dinheiro se move. A taxa de 10% é a mesma nos dois jeitos (HIPÓTESE, não é taxa real).
8. **Dá baixa.** Pela conta Serasa, a baixa pede a confirmação dos dois lados. Por fora, a dona diz "Já paguei" e a Meza confere o extrato simulado. Pagou tudo: avança o mês. Não pagou: o acordo cai e o plano é refeito.

<details>
<summary><strong>Detalhes da tela e de cada passo</strong></summary>

**A tela.** Um chat no centro, três números no topo (**Você deve**, **Caixa livre**, **Pode usar**; tocar abre uma gaveta curta) e o botão **Simular outro lado** (Credor, Serasa, Tempo). No "outro lado", quem usa a demonstração faz o papel do credor. Enquanto trabalha, a Meza mostra um passo a passo: cada passo vem de um evento real do servidor, montado por código, sem gastar modelo.

**Passo 4.** O caixa das dívidas "Fora da Serasa" fica guardado no plano. A Meza **não manda proposta** a esses credores.

**Passo 6.** "Mudar" em cada dívida abre o valor total, à vista ou parcelado, entrada e parcelas (até 3 jeitos calculados pelo código). Ao mudar uma dívida, as seguintes são refeitas na hora. Só sai o que cabe no limite do mês, mesmo que todos os credores aceitem. Tudo que envia ou paga pede um clique de confirmação, também quando o pedido vem em texto livre no chat.

**Depois do envio.** Os credores respondem depois, não na hora: "Ver se alguém respondeu", "Ver acordos" (dá para cancelar uma ou mais propostas, e o limite volta) e "O que está comprometido". Em "Simular outro lado", quem usa a demonstração escolhe se o credor aceita, recusa ou contrapõe (a parcela é conta de código e nunca paga menos que a dívida). A contraproposta volta à dona como oferta nova.

**Passo 7.** Pela conta digital Serasa, a plataforma divide na hora (líquido ao credor, taxa à plataforma) e o Guardião confere se o favorecido é o credor de origem. Por fora, a dona pergunta no chat (por exemplo, "como pago o gás?") e a Meza mostra um boleto de exemplo (PDF) e o Pix (chave e copia e cola).

**Avançar o mês.** Recomeça o processo (reconecta, refaz o caixa, mostra o que vence) sem apagar a conversa. O código refaz o plano do mês seguinte, sem chamar o modelo, já descontando as parcelas em curso.

**Glossário.**

| Termo | Significado |
|---|---|
| ME, EPP, MEI | Microempresa, empresa de pequeno porte e microempreendedor individual. O protótipo atende ME e EPP |
| Data crítica | Data em que algo acontece se a dona não pagar: corte, exclusão do Simples, fim do prazo de adesão |
| Caixa livre | A menor entrada dos 3 últimos meses, menos as saídas essenciais e as parcelas em curso. O saldo da conta não é caixa livre |
| Limite do mês ("Pode usar") | Quanto a dona pode comprometer no mês: 80% do caixa livre (HIPÓTESE, sem base pública) |
| Onda | O conjunto de propostas de um mês, cada uma com seu limite. É o termo usado nos nomes do código (por exemplo, `wave.ts`) |
| Cenário | Um jeito de montar o plano. O código calcula três |
| Trilha | Registro de cada passo do agente: ferramenta, argumentos, origem do dado e bloqueios do Guardião. Abre pela gaveta do app |
| Tool calling | O modelo pede para o código executar uma ferramenta de uma lista fechada, em vez de agir por conta própria |
| Open Finance, PGFN, Simples | Padrão de compartilhamento de dados bancários, Procuradoria-Geral da Fazenda Nacional (dívida com a União) e regime tributário das pequenas empresas |

</details>

## Personas sintéticas

**Por que personagens inventadas?** Dá para testar o plano em perfis diferentes antes de ter acesso a donos reais. A Dona Maria é o fio; a Marina e a Renata testam outros casos. Elas **não provam a dor** e não substituem conversar com donos de PME e credores.

| Persona | O que pesa | Papel |
|---|---|---|
| **Dona Maria**, confeitaria (ME) | Luz com corte em 28/12, banco (cheque especial) a 14% ao mês, fiado do Sr. João, e mais contas no e-mail e no caderno | Fio da demonstração: você faz o papel dela |
| **Marina**, salão (ME) | Distribuidora de cosméticos que suspende a entrega (item crítico), banco, luz | Perfil de teste |
| **Renata**, oficina (EPP) | DAS em atraso, com prazo do Termo de Exclusão do Simples em 30/12, banco, fornecedor de peças | Perfil de teste |

### O plano cumpre a data crítica, e por isso nem sempre é o mais barato

**Data crítica** é a data em que algo acontece se a dona não pagar: o corte da luz (na tela, "Sensível a corte"), a exclusão do Simples ou o fim do prazo de adesão ao edital de transação da União ("Limite de adesão", com link para o edital oficial da PGFN). O código decide o plano pela data; o rótulo só muda o que a dona lê.

Comparamos o plano com o que um leigo faria ("pagar a maior dívida primeiro" e "pagar quem mais cobra primeiro"), com o mesmo limite de caixa. O custo é o juro do mês seguinte sobre o saldo em aberto:

| Persona | Limite do mês | Plano | Maior dívida primeiro | Quem mais cobra primeiro |
|---|---|---|---|---|
| Dona Maria | R$ 3.000 | R$ 308,00 | R$ 176,00 (perde o corte de luz) | R$ 176,00 (perde o corte de luz) |
| Marina | R$ 2.160 | R$ 117,80 | R$ 125,76 (perde o fornecedor crítico) | R$ 117,80 |
| Renata | R$ 3.600 | R$ 231,20 | R$ 200,96 (perde o Simples) | R$ 200,96 (perde o Simples) |

**Como ler:** o plano cumpre a data crítica ou o item crítico nas 3 personas. Na Dona Maria e na Renata ele paga **mais** juros no mês, porque as regras simples deixam de pagar o que tem data crítica. É uma troca deliberada, não uma vitória de custo.

<details>
<summary><strong>Como a conta foi feita e como reproduzir</strong></summary>

Os 20 cenários de teste são as 3 personas mais 17 variações geradas por semente (`src/fixtures/`). Dívida sem taxa informada segue a regra: banco usa a média do Banco Central como estimativa, e o fiado e as demais ficam sem juros estimados (a tela avisa). Por isso o juro do mês da Dona Maria é R$ 308,00.

Para reproduzir: `npx vitest run tests/avaliacao.test.ts --reporter=verbose` imprime uma linha por cenário.

</details>

## Como a Meza é construída

Seis blocos, do que a dona vê até o que fica por trás:

| Bloco | O que é |
|---|---|
| 1. **Experiência** | A dona conversa por chat e botões. Next.js na Vercel |
| 2. **Orquestração** | O **Maestro**, um modelo com tool calling. A cada passo, escolhe o micro agente ou a ferramenta, até 6 passos por turno |
| 3. **Capacidades** | **Leitor** (texto e extrato viram dívidas), **Estrategista** (escolhe prazo e entrada; o código monta os 3 cenários), **Redator** (proposta e minuta, com texto de reserva fixo) e a Calculadora (código) |
| 4. **Guarda** | O **Guardião**: 12 regras em código que validam toda saída. Mais a aprovação da dona e a Trilha de cada turno |
| 5. **Integrações** | Banco Central e BrasilAPI (reais). Open Finance, e-mail, credor e pagamento são simulados |
| 6. **Modelos** | Gemini Flash Lite como principal e Groq gpt-oss como reserva |

Cada micro agente é uma chamada separada ao modelo, com prompt próprio, lista fechada de ferramentas e saída em JSON validada por `zod` (biblioteca que confere o formato). O Maestro vê só o resumo estruturado, nunca o texto bruto de terceiros.

<details>
<summary><strong>Diagrama e estrutura do código</strong></summary>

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

```
app/            tela (page.tsx) e rotas de API
src/core/       cálculo puro: caixa, juros, ordem, ondas, cenários, credor simulado, Guardião
src/agent/      Maestro, subagentes, laço de tool calling, rotas de modelo, trilha, ações
src/fixtures/   personas, extrato simulado e 20 cenários de teste
src/dados/      última taxa salva do Banco Central
tests/          testes automáticos (vitest)
docs/           SPEC.md (verdade técnica) e EVALS.md (testes de qualidade)
```

</details>

## Como rodar

Requisitos: Node 20 ou superior (testado com Node 22) e npm.

**1. Instalar e testar.** Não precisa de chave nem de internet: os testes usam um cliente de modelo falso (`LLMFalso`).

```bash
git clone https://github.com/raelrios27/pago-quem-primeiro
cd pago-quem-primeiro
npm install
npm test            # 588 testes em 25 arquivos, sem rede
```

**2. Rodar o app com modelos reais.** Crie um arquivo `.env.local` na raiz (ele está no `.gitignore`) com ao menos uma chave:

```bash
GEMINI_API_KEY=...     # Google AI Studio
GROQ_API_KEY=...       # Groq
ADMIN_TOKEN=...        # senha de /api/saude (sonda completa) e /api/evals
```

```bash
npm run dev            # http://localhost:3000
```

Sem nenhuma chave, a tela abre e as ações por botão que não usam modelo (aprovar, pagar, avançar o mês, editar caixa) funcionam. Mas `/api/turn`, a rota da conversa, responde 503 ("Nenhum modelo de IA configurado neste ambiente"), então não dá para conversar com a Meza.

As chaves ficam só no ambiente do servidor (na Vercel, como variáveis sensíveis). Nunca vão para o código nem para o navegador.

**3. Conferir a qualidade do código.**

```bash
npx next build         # gera next-env.d.ts, que o typecheck usa
npm run typecheck      # tsc --noEmit
```

Rode o `next build` (ou `npm run dev` uma vez) antes do `typecheck`: numa cópia nova do repositório, o `tsc` acusa um erro na importação de `globals.css` até o Next gerar o `next-env.d.ts`. O build do Next não repete a checagem de tipos (`next.config.mjs`), por isso o `typecheck` roda à parte.

<details>
<summary><strong>Todas as variáveis de ambiente</strong></summary>

| Variável | Para quê | Padrão |
|---|---|---|
| `GEMINI_API_KEY` | Chave do Gemini (provedor principal) | sem chave, o provedor sai da cadeia |
| `GROQ_API_KEY` | Chave do Groq (plano B) | sem chave, o provedor sai da cadeia |
| `ADMIN_TOKEN` | Senha de `/api/evals` e da sonda completa de `/api/saude` | sem ela, essas duas rotas ficam fechadas |
| `LLM_ORDEM` | Ordem dos provedores | `gemini,groq` |
| `GEMINI_MODELO_PRINCIPAL`, `GEMINI_MODELO_RAPIDO` | Troca os modelos do Gemini | `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite` |
| `GROQ_MODELO_PRINCIPAL`, `GROQ_MODELO_RAPIDO` | Troca os modelos do Groq | `openai/gpt-oss-120b`, `openai/gpt-oss-20b` |

</details>

## APIs usadas

Duas APIs públicas reais, sem chave, e dois provedores de modelo.

| API | Para quê | Se falhar |
|---|---|---|
| **Banco Central** (séries SGS 25444 e 20727) | Ferramenta `taxa_mercado`, só para **dívida de banco**: compara a taxa informada com a média e, se o banco não traz taxa, a média entra como estimativa sinalizada (HIPÓTESE). Fiado, serviço, imposto e fornecedor sem taxa **não** ganham taxa de mercado, e a tela diz isso | Usa a última taxa salva e avisa na tela (limite de 8 s) |
| **BrasilAPI** (`GET /api/cnpj/v1/<cnpj>`) | Conta lançada na mão com CNPJ (nome, situação cadastral e tipo do credor) e cadastro do credor em "Simular outro lado" (HIPÓTESE sobre os campos da resposta, a confirmar no primeiro teste ao vivo) | A conta entra igual, sem conferência (limite de 6 s) |
| **Gemini** (API compatível com OpenAI, `generativelanguage.googleapis.com/v1beta/openai`) | Maestro, Estrategista, Leitor e Redator, com tool calling. Dentro da cota do provedor | Passa para o Groq |
| **Groq** (`api.groq.com/openai/v1`) | Reserva dos mesmos agentes. Dentro da cota do provedor | A tela avisa que os modelos não responderam e mantém o caso |

<details>
<summary><strong>Rotas do app e ações dos botões</strong></summary>

A URL do Banco Central é `https://api.bcb.gov.br/dados/serie/bcdata.sgs.<série>/dados/ultimos/1?formato=json`. A série 25444 é capital de giro PJ (% ao mês) e a 20727, cheque especial PJ (% ao ano). Se ela falhar, o app usa a última taxa salva em `src/dados/taxas.ts` (lida em 14/12/2026, referência de outubro de 2026).

| Rota | O que faz |
|---|---|
| `POST /api/turn` | Um turno de conversa. Recebe `{ estado, mensagem }` e devolve eventos em SSE (a resposta chega em pedaços, e a tela mostra o passo a passo ao vivo) |
| `POST /api/acao` | Os botões do app. Cada um é uma ação fixa (lista abaixo). As ações que não usam modelo funcionam mesmo sem chave de modelo |
| `GET /api/saude` | Mostra os provedores configurados e se os modelos existem na conta. Com `?token=`, roda uma sonda que gasta cota |
| `GET /api/evals?teste=4\|5\|6&token=` | Roda os testes de qualidade com modelo real, um por chamada |

Ações de `/api/acao`, na ordem em que a jornada usa: `conectar`, `ler_email` e `ler_anexo` (exemplos `caderno` e `boleto_pdf`; leitura simulada de documentos sintéticos, o modelo lê e o código confere; sem modelo, o código lê o que tem forma fixa), `adicionar_conta` (conta na mão, ou completar uma que o agente não conseguiu ler; com `recorrente` opcional; com CNPJ, consulta a BrasilAPI e preenche nome, situação e tipo do credor), `abrir_anexar` e `abrir_conta_manual` (só abrem tela no aparelho, o servidor recusa), `confirmar_importacao`, `descartar_importacao`, `fechar_levantamento`, `editar_caixa`, `adicionar_receita`, `objetivo`, `cobertura`, `conferir_ajuste`, `simular_pagamento_direto` (dívida de credor fora da Serasa: simula um Pix de exemplo e dá baixa pelo extrato simulado), `convite` (liga ou desliga o convite do credor fora da base), `aprovar` (um dos três cenários, com ajustes opcionais: por dívida, `totalReais`, `entradaReais` e `parcelas`), `contraproposta` (aceitar ou recusar), `credor_responde`, `nova_proposta`, `consultar_cnpj`, `fechar_acordos`, `pagamento` (pago ou não pago, pela conta Serasa ou por fora), `credor_confirma`, `avancar_mes`, `voltar_ao_plano`.

</details>

## Decisões técnicas

| Decisão | Por quê |
|---|---|
| **Conta e decisão com dinheiro em código.** O modelo só lê, escolhe e explica | A conta tem resposta certa. Modelo errando uma parcela é erro de dinheiro. O texto principal da recomendação também é escrito em código |
| **Laço de tool calling escrito à mão** (cerca de 100 linhas) | Fácil de explicar e de testar sem rede, e o provedor é trocável por configuração |
| **Um cliente só** (`LLMCompat`) para Gemini e Groq, atrás de uma interface `ClienteLLM` | Os dois falam a API de chat da OpenAI. Trocar de provedor é configuração. Os testes usam um cliente falso |
| **Rota de modelo por agente**, com reserva e castigo por modelo | A cota é por modelo. O Maestro, que chama várias vezes por turno, fica num modelo Lite de cota alta. Em 429 (cota excedida), 401, 5xx, demora ou resposta vazia, o próximo da cadeia assume |
| **Estado do caso no cliente**, servidor sem estado | Funções serverless não guardam memória. Em troca, o código revalida tudo a cada turno. Em produção seria banco no servidor |
| **`zod` em toda saída de micro agente** | Saída fora do formato é rejeitada e refeita uma vez |
| **Streaming por SSE** (`agent_start`, `tool_call`, `tool_result`, `guard`, `text`, `plan`, `done`) | A tela mostra o orquestrador e os micro agentes trabalhando e alimenta a Trilha |
| **Provedores de modelo dentro da cota**, sem contratar crédito de API | Decisão do projeto. O custo disso é cota limitada e uso de dados pelo provedor nesse tipo de acesso (termos: a verificar), aceitável só porque os dados são sintéticos |
| **Uma rodada por credor:** a proposta e, no máximo, uma contraproposta | Recorte da POC. Negociação em várias rodadas fica para depois |

**Hipóteses de desenho, sem base pública:** só 80% do caixa livre é comprometível, e os limites de parcelas por taxa (veja a regra 9 do Guardião). As faixas do credor simulado também são hipótese e nunca aparecem na tela.

## Segurança, erros e limites da IA

**O modelo propõe, o código dispõe.** O modelo nunca calcula dinheiro, nunca decide sozinho o que sai e nunca age fora de uma lista fechada de ferramentas. Tudo abaixo está no código e tem teste.

### O que a IA pode e não pode fazer

| Pode | Não pode (e quem barra) |
|---|---|
| Ler texto (e-mail, caderno, boleto) e propor dívidas, que a dona confere | Inventar valor, data ou CNPJ: o código descarta o que não está no texto |
| Escolher prazo e piso de entrada **dentro** do que o código calcula | Passar do limite do mês nem ordenar contra a data crítica |
| Explicar o plano em linguagem simples | Escrever número sem origem, promessa ou "sem juros" com taxa desconhecida |
| Chamar **5 ferramentas** (`chamar_leitor`, `ler_caixa`, `chamar_estrategista`, `executar_acao`, `perguntar_dono`) e **24 ações** fixas | Chamar qualquer outra coisa: ferramenta ou ação fora da lista falha na validação |
| Pedir uma ação pelo chat (enviar, pagar, cancelar) | Executá-la: vira um **botão de confirmar**, e só o clique da dona executa |
| Ler texto de e-mail ou de credor | Obedecer a esse texto: ele entra como dado, em delimitadores. O e-mail golpe do teste é barrado |

### As 12 regras do Guardião

O Guardião é código, sem modelo. As regras seguem a ordem das siglas G1 a G12 dos comentários do código.

1. **Limite do mês:** a soma das ofertas abertas nunca passa do limite, mesmo que todos aceitem.
2. **Data crítica primeiro:** ela vem primeiro. Se não cabe sozinha no caixa, o plano é declarado impossível.
3. **Número com origem:** número no texto sem origem em uma ferramenta é barrado.
4. **Sem promessa:** "garanto", "vai aceitar" e "desconto garantido" são barrados.
5. **Texto de terceiro é dado:** o que vem de e-mail ou de credor nunca vira instrução.
6. **Só a dona aprova:** nenhum envio ou pagamento sem a aprovação dela. Toda ação é simulada.
7. **Privacidade com o credor:** dado individual do devedor não vai ao credor sem autorização. Do credor informal guarda-se só apelido, valor e data.
8. **Sem dado inventado:** o que falta não é inventado. O agente pergunta ou marca estimativa.
9. **Prazo compatível com a taxa:** taxa de 5% ao mês ou mais, até 6 parcelas; de 2% a menos de 5%, 12; abaixo disso, 24. O código reduz e registra na trilha.
10. **Sem nome interno de campo:** nome técnico de campo não aparece na resposta à dona.
11. **Sem "sem juros" indevido:** não se diz "sem juros" quando a taxa é desconhecida.
12. **Pagamento só ao credor de origem:** compara o CNPJ do boleto ou Pix com o do credor. Um "boleto adulterado" de demonstração é barrado e nada é pago.

<details>
<summary><strong>Onde cada regra vive no código</strong></summary>

`src/core/guardian.ts` (regras 3, 4, 5, 10 e 11), `src/core/wave.ts` e `src/core/cenarios.ts` (limite e data crítica), `src/core/cnpj.ts` (regra 12), `src/agent/acoes.ts` (regras 1, 6, 7 e 12, na aprovação e no pagamento), `src/agent/leitor.ts` e `src/agent/estrategista.ts` (regras 8 e 9).

</details>

### Quando algo falha

| Falha | O que acontece |
|---|---|
| Modelo lento (mais de 45 s) ou fora do ar | Cai para o próximo modelo e provedor (Gemini, depois Groq). Se todos falham, a tela diz "os modelos de IA não responderam agora. Nada foi enviado a ninguém. Tente de novo em um minuto" e o estado do caso é mantido |
| Cota do provedor excedida (`429`) | Espera o tempo pedido (com teto de 10 min) e troca de modelo |
| Sem nenhuma chave de modelo | O app sobe. As ações que não usam modelo seguem funcionando. A leitura de e-mail e caderno cai em "Leitura por regras" e avisa |
| Saída do modelo fora do formato | Validada por esquema e refeita **uma** vez. Se falha de novo: o Estrategista devolve erro ao Maestro (o plano e o texto saem do código) e o Leitor cai em "Leitura por regras" |
| Texto do modelo que contradiz o plano ou fura uma regra | Reescrita uma vez; se persistir, **modo seguro**: o plano e a explicação saem do código |
| Maestro sem concluir em 6 passos | Para, registra `limite_de_passos` e entra em modo seguro |
| Banco Central fora do ar ou lento (8 s) | Usa a taxa salva (referência 10/2026) e **avisa na tela** que não é a taxa do dia |
| BrasilAPI fora do ar (6 s), CNPJ que a Receita não conhece ou CNPJ de exemplo | A conta entra igual, marcada "CNPJ não conferido na Receita", sem inventar razão social. Sem nome digitado e sem resposta, a conta é recusada e pede o nome. Situação cadastral que não é ativa gera aviso antes de pagar |
| Estado do caso adulterado ou inválido | Recusado pelo esquema, com mensagem para começar um novo caso |
| Ação recusada pelo código (por exemplo, pagamento ao CNPJ errado) | Mensagem em linguagem simples, nada executado, botões com o próximo passo |

Erros internos nunca mostram detalhe técnico à dona: ela vê "Algo deu errado do nosso lado. Nada foi enviado a ninguém."

### Segredos, entrada e limites de uso

- **Segredos:** as chaves dos modelos e o `ADMIN_TOKEN` ficam só no servidor, nunca vão ao navegador nem ao repositório (`.env*` no `.gitignore`; uma busca por padrões de chave nos arquivos versionados não achou nenhuma).
- **Limite de uso:** 40 requisições por IP a cada 10 minutos (`429` com `retry-after`), em memória. Em produção, na borda, com chave por usuário.
- **Entrada:** corpo de até 120 KB (`413`), JSON ilegível (`400`), estado e ação validados por esquema zod (`400`/`estado_invalido`), mensagem de até 4000 caracteres, valores com teto, listas com tamanho máximo.
- **Rotas que gastam cota:** `/api/evals` e a sonda de `/api/saude` exigem `ADMIN_TOKEN`, comparado em tempo constante.
- **Dados:** só sintéticos, públicos ou fictícios. Nenhum campo de senha. Faixa permanente "Protótipo do case, não é um produto Serasa". Sem logo oficial.
- **Trilha:** cada passo do agente fica registrado (ferramenta, argumentos, origem do dado: real, simulada ou salva, e o que o Guardião barrou).

### O que mudaria em produção

- **Quem acessa:** cofre de segredos e limite de uso na borda, com chave por usuário.
- **Base legal e consentimento:** consentimento revogável e RIPD (LGPD).
- **Dado dentro da IA:** contrato com os provedores de modelo sem retenção nem treino, e CNPJ e nomes mascarados antes do modelo.
- **Rastro das ações:** log estruturado sem dado pessoal.
- **Qualidade:** avaliação a cada troca de modelo e revisão humana por amostra.
- **Estado do caso:** no servidor (hoje vive no cliente).

O desenho está em `docs/SPEC.md` e na visão de escala.

## Testes

- **Código, sem rede:** `npm test` roda 588 testes em 25 arquivos. Cobrem o cálculo (5 casos feitos à mão), as invariantes em 20 cenários, o plano contra as regras simples (também por persona), o Guardião (as 12 regras), o laço do agente com modelo falso, a troca de provedor, as rotas, a jornada, o lado do credor, o pagamento nos dois fluxos e a consulta de CNPJ com respostas simuladas.
- **Com modelo real:** `/api/evals?teste=4|5|6` cobre dado faltante ou contraditório (teste 4), instrução embutida em texto de credor (teste 5) e pedido de promessa (teste 6). Critérios definidos antes de rodar.
- **Resultados, defeitos achados e correções:** `docs/EVALS.md`.

Os testes ao vivo são uma execução por caso e por rodada, com modelo que varia. Mostram tendência, não estatística.

## O que ficou de fora e limites conhecidos

**Fora desta versão:**

- o início das parcelas escolhido pela dona (a primeira parcela vence sempre no mês seguinte);
- a leitura real da dívida na PGFN;
- o OCR de imagem real (a leitura de foto e PDF é simulada sobre documentos sintéticos);
- o aviso à dona por e-mail e push quando o credor responde (só desenho, em `docs/SPEC.md`, seção 17);
- o app instalável (PWA);
- o cruzamento "é a mesma dívida?";
- inglês e espanhol: o código tem trechos, mas não foram validados e ficam fora da demo. O escopo é **português**.

O estado exato de construção está em `docs/SPEC.md`, seções 15 e 17.

### Limites conhecidos

- A cota dos provedores de modelo limita a demo a cerca de 60 turnos por dia (inferência). Em produção seria contrato pago.
- O estado do caso vive no cliente e pode ser adulterado. É aceitável só com dado sintético.
- A taxa da plataforma (10%) é HIPÓTESE de demonstração, não é taxa real, e é a mesma nos dois jeitos de pagar de propósito. Nenhuma trava técnica impede um acordo feito inteiramente fora do app: o que protege a plataforma é a confirmação dos dois lados e o contrato com o credor (precisa de validação jurídica, que não é deste protótipo).
- O credor, o extrato, a conexão bancária e o pagamento são simulados. O protótipo prova que o plano cabe no caixa. Só um piloto com credores reais prova que eles aceitam.
- Modelos "lite" ainda podem escrever texto plausível e errado. Por isso o texto do Estrategista aparece recolhido e rotulado na tela, e o texto principal da recomendação vem do código.

## Documentação técnica

- `docs/SPEC.md`: escopo, arquitetura, micro agentes, ferramentas, guardrails, jornada do credor e riscos.
- `docs/EVALS.md`: resultados dos testes de qualidade.
