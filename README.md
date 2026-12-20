# Estúdio de aprovação

Painel local para **assistir, aprovar, reprovar com nota no tempo do vídeo e agendar** os vídeos dos seus canais. Roda só com Node, sem instalar nada, e lê os vídeos direto das pastas do seu computador.

Foi pensado para quem produz vídeo (sozinha, com editor ou com agente de IA) e quer um lugar único onde decide o que vai ao ar. Quem corrige lê a decisão em arquivo, então o painel funciona como a ponte entre quem aprova e quem produz.

## O que tem

- **Aprovação** com três abas (Pendentes, Reprovados, Aprovados).
  - O vídeo toca no cartão, com a barra de tempo e os marcadores do episódio.
  - **Notas no tempo:** pause, marque o ponto e escreva o que corrigir. O rascunho salva sozinho, então dá para assistir em mais de uma sentada.
  - **Legenda na tela:** carrega a legenda do vídeo; clicar numa palavra pausa no instante dela e a nota nasce ali.
  - **Reprovar exige motivo** (comentário ou nota no tempo) e os botões de motivo são os que você configurar.
  - **Escolha de capa A/B e de título**, com a referência ao lado para comparar.
  - **Histórico** de cada veredito. Se o vídeo for renderizado de novo, ele volta sozinho para Pendentes (a versão é a data do arquivo), para nunca aprovar um e postar outro.
- **Agenda:** os posts dia a dia, de ontem até três semanas à frente, por rede (YouTube, Instagram, TikTok, Facebook) e horário.
- **Vídeos:** a biblioteca do canal, com busca, filtro por situação e o agendamento de cada vídeo.
- **Vários canais** no mesmo painel, com um seletor no topo da barra lateral.

O painel **não publica nada sozinho**: ele registra as decisões. Quem posta, posta por fora.

## Como rodar

Precisa de [Node 20 ou mais novo](https://nodejs.org). O ffmpeg é opcional (só serve para tirar a capa de vídeos que não têm `capa.jpg`).

```bash
npm start
```

Abra http://127.0.0.1:4600. Já vem com um canal de exemplo em `exemplo/canal-demo` para você ver tudo funcionando.

Para abrir no celular na mesma rede Wi-Fi: `HOST=0.0.0.0 npm start` (no PowerShell: `$env:HOST="0.0.0.0"; npm start`). **O painel não tem login**, então só faça isso em rede de casa.

Outra porta: `PORT=4700 npm start`.

## Ligar aos seus canais

Edite `estudio.config.json`:

```json
{
  "nome": "Estúdio da Fulana",
  "porta": 4600,
  "motivos": ["Voz", "Texto", "Visual", "Ritmo", "Som"],
  "canais": [
    { "id": "meu-canal", "nome": "Meu canal", "raiz": "D:/Canais/meu-canal" },
    { "id": "outro-canal", "nome": "Outro canal", "raiz": "D:/Canais/outro-canal", "pastaPadrao": "^ep-\\d+-" }
  ]
}
```

- `id`: curto, só letras, números e hífen. Não mude depois, porque as decisões ficam amarradas a ele.
- `raiz`: a pasta do canal. Pode ser absoluta ou relativa ao arquivo de config.
- `pastaPadrao` (opcional): expressão regular com o nome das pastas de vídeo. O padrão é `^video-\d+-`, ou seja `video-01-tema`, `video-02-outro-tema`. O número depois do primeiro hífen é o número do episódio.
- `motivos`: os botões de motivo da reprovação.

Para usar outro arquivo de config: `ESTUDIO_CONFIG=/caminho/config.json npm start`.

## Como cada vídeo deve estar na pasta

```
meu-canal/
├── ordem-postagem.json          (opcional) ordem e data pensada de cada vídeo
├── fora-do-painel.json          (opcional) pastas que já saíram e não precisam de aprovação
├── revisoes.jsonl               gravado pelo painel: uma linha por veredito
└── video-01-como-comecar/
    ├── video.mp4                OBRIGATÓRIO: o render final
    ├── legenda.txt              a primeira linha é o título; o resto, a descrição
    ├── capa.jpg                 (ou capa-final.jpg)
    ├── capa-A.jpg, capa-B.jpg   opções de capa para escolher no painel
    ├── titulos.json             { "opcoes": ["Título 1", "Título 2"] }
    ├── legenda.srt              legenda com tempo, usada na aprovação detalhada
    ├── referencia.json          { "titulo": "...", "url": "...", "canal": "..." }
    ├── referencia.jpg           capa do vídeo de referência
    ├── marcadores.json          pontos na linha do tempo (veja abaixo)
    ├── rotulo.txt               etiqueta curta para distinguir versões do mesmo vídeo
    └── escolha.json             gravado pelo painel: capa e título escolhidos
```

Só o `video.mp4` é obrigatório. O resto aparece no painel quando existe. Um vídeo novo aparece sozinho, sem reiniciar.

**`ordem-postagem.json`**

```json
{ "ordem": [
  { "video": "01", "data": "seg 22/12", "formato": "A" },
  { "video": "02", "data": "ter 23/12", "formato": "B" }
] }
```

A lista de Pendentes sai nessa ordem, e a data aparece no topo do cartão.

**`marcadores.json`**: tempos em segundos do `video.mp4` atual.

```json
[
  { "t": 3.2, "tipo": "insercao", "texto": "Entra a vinheta aqui" },
  { "t": 7.0, "tipo": "atencao", "texto": "Conferir o número dito" },
  { "t": 9.0, "fim": 11.5, "tipo": "corrigido", "texto": "Cena refeita" }
]
```

`insercao` (★), `atencao` (!) e `corrigido` (✓, com faixa verde do `t` até o `fim`). Serve para o editor mostrar ao aprovador onde mexeu.

**Legenda na aprovação:** o painel lê `legenda.srt` da pasta do vídeo. Se o seu render gera a legenda por palavra, grave `legendas/<pasta-do-video>.json` na raiz do canal com `{ "versao": <data do video.mp4 em ms>, "trechos": [{ "inicio": 0.5, "fim": 0.9, "texto": "palavra" }] }`.

## Passando a decisão para quem corrige

Cada veredito vai, uma linha por vez, para `revisoes.jsonl` na pasta do canal. Para ler as notas dos vídeos reprovados:

```bash
npm run notas -- meu-canal            # todos os reprovados
npm run notas -- meu-canal video-01-como-comecar
```

Se você produz com um agente de IA, diga a ele para rodar esse comando antes de qualquer correção e para gravar o render novo no mesmo `video.mp4`. O vídeo volta sozinho para Pendentes.

## Onde ficam os dados

- Decisões, notas, agendamentos e rascunhos: `data/estado.json` (não vai para o Git).
- Os vídeos nunca são copiados: o painel lê das pastas.

Faça backup do `data/estado.json` de vez em quando.

## Testes

```bash
npm test
```

## Adaptando

- Mais redes na agenda: acrescente em `NETWORKS` (`state.mjs`) e em `NETS` e `SHORT` (`public/app.js`); a cor da rede é `.net.<rede>` em `public/app.css`.
- Cores e fontes: variáveis no começo de `public/app.css`.
- Nome do painel: `nome` no `estudio.config.json`.
