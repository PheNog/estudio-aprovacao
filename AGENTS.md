# Instruções para o agente: instalar e configurar o Estúdio de aprovação

Este repositório é um painel local (Node, sem dependências) para aprovar, reprovar com nota no tempo do vídeo e agendar os vídeos dos canais do YouTube da dona. Leia o `README.md` para o contrato das pastas. Fale em pt-BR, informal.

## 1. Instalar

1. Confira `node -v` (precisa de 20 ou mais novo). Se faltar, peça para ela instalar o Node LTS e espere.
2. `ffmpeg -version` é opcional (só tira capa de vídeo sem `capa.jpg`). Se faltar, avise e siga.
3. Não existe `npm install`: não há dependências.
4. Rode `npm test`. Tem que passar tudo antes de mexer em qualquer coisa.
5. Rode `npm start`, abra http://127.0.0.1:4600 e confirme que o canal de exemplo aparece em Aprovação, Agenda e Vídeos. Pare o servidor depois (só o processo que você iniciou).

## 2. Descobrir o que ela tem (pergunte, não suponha)

Pergunte numa mensagem só:
- Quantos canais e o nome de cada um.
- A pasta no computador onde ficam os vídeos finais de cada canal.
- Como os arquivos estão organizados hoje: uma pasta por vídeo, ou arquivos soltos? Como se chama o arquivo final?
- Se já tem legenda (.srt), capa e título em arquivos.
- Quais motivos de reprovação ela usa (ex.: Voz, Texto, Visual, Ritmo, Som).
- Quais redes ela agenda (YouTube, Instagram, TikTok, Facebook).

Olhe as pastas dela antes de propor o encaixe.

## 3. Configurar

Edite `estudio.config.json` (use barras normais nos caminhos, mesmo no Windows):

```json
{
  "nome": "Estúdio de <nome dela>",
  "porta": 4600,
  "motivos": ["..."],
  "canais": [
    { "id": "canal-um", "nome": "Nome do canal", "raiz": "D:/Canais/canal-um" }
  ]
}
```

- `id`: curto, minúsculo, sem espaço. **Nunca mude depois**: as decisões ficam amarradas a ele.
- Os testes (`npm test`) leem o `estudio.config.json`. Antes de trocar o canal de exemplo pelos reais, copie o config original para `exemplo/estudio.config.json` (com `"raiz": "./canal-demo"`) e aponte `test/estudio.test.mjs` para ele (`../exemplo/estudio.config.json`). Mantenha a pasta `exemplo/`.
- Se as pastas dela não seguirem `video-NN-tema/video.mp4`, escolha a opção mais simples, nesta ordem:
  1. Ajustar `pastaPadrao` (regex do nome da pasta), ex.: `"^ep-\\d+-"`. O número do episódio é o que vem depois do primeiro hífen.
  2. Se o arquivo final tiver outro nome, ajustar em `catalog.mjs` a linha `const video = join(dir, 'video.mp4')`.
  3. Só então propor que ela passe a salvar o render final como `video.mp4` dentro de uma pasta por vídeo.
- Redes: se ela usar outras além das quatro, acrescente em `NETWORKS` (`state.mjs`), em `NETS` e `SHORT` (`public/app.js`) e a cor `.net.<rede>` em `public/app.css`.

## 4. Verificar com um vídeo de verdade

1. Rode `npm start` e abra o painel. Confira que os vídeos reais aparecem em Pendentes e que o vídeo toca e pula no tempo.
2. Teste a aprovação só com um vídeo que ela autorizar: reprovar sem motivo deve recusar; reprovar com uma nota no tempo deve gravar uma linha em `revisoes.jsonl` na pasta do canal; `npm run notas -- <canal-id>` deve imprimir a nota.
3. Depois do teste, desfaça o que gravou (apague as linhas de teste do `revisoes.jsonl` e o veredito de teste em `data/estado.json`). Não deixe veredito de teste valendo.
4. Mostre a tela para ela e só então diga que está pronto.

## 5. Ligar à produção dela

- Explique, em poucas linhas, onde o render final precisa cair (a pasta do canal) e que um render novo no mesmo `video.mp4` volta o vídeo sozinho para Pendentes.
- Escreva no `AGENTS.md`/`CLAUDE.md` do projeto de vídeo dela (não neste repositório) onde fica o painel, o comando `npm start` e que, antes de qualquer correção, se lê `npm run notas -- <canal-id>`.
- Deixe um jeito fácil de subir o painel (atalho, script ou o próprio `npm start` anotado).

## Regras

- O painel **não publica nem agenda nada nas redes**: só registra. Não ligue publicação automática sem ela pedir.
- Sem login: mantenha `HOST` em `127.0.0.1`, a menos que ela peça para abrir na rede de casa.
- `data/estado.json` guarda tudo o que ela decidiu. Não apague, não reescreva à mão e não coloque no Git (já está no `.gitignore`).
- Não suba para o GitHub caminhos pessoais, `data/`, `revisoes.jsonl` nem vídeos dela.
- Mudou código? Rode `npm test`. Comentários só onde a lógica for realmente complexa.
