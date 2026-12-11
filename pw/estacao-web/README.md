# Painel da Estação Meteorológica

Trabalho de Programação para a Web I (II e III Unidades). Aplicação front-end que controla e exibe
os dados da estação meteorológica simulada pelo servidor Java do professor.

Tecnologias: HTML, CSS com Bootstrap 5.3, JavaScript gerado a partir de TypeScript e jQuery 4.
Gráficos (gauge, barras, bússola, histogramas) desenhados em SVG à mão, sem biblioteca de gráficos.

## Como executar

1. Inicie o simulador (Java 11+):

   ```bash
   cd servidor
   javac -d out EstacaoMeteorologicaServer.java
   java -cp out pw1.simuladorestacaometeorologica.EstacaoMeteorologicaServer
   ```

   Ele sobe em `http://localhost:8080`.

2. Abra `index.html` no navegador (duplo clique já funciona; o servidor libera CORS).
3. Entre com `admin` / `123456`.

jQuery e Bootstrap estão em `vendor/`, então o painel funciona sem internet. Só o mapa e as
fontes IBM Plex precisam de conexão.

### Recompilar o TypeScript

O código-fonte está em `ts/`. O JavaScript em `js/` já vem compilado, mas, se alterar algo:

```bash
npm install
npm run build      # equivale a: npx tsc -p .
```

## Estrutura

```
index.html          telas: login, painel, séries históricas, administração
css/style.css       tema (baseado no protótipo)
ts/tipos.ts         constantes do protocolo: sensores, tipos, códigos de retorno
ts/api.ts           comandos HTTP aut, get, set, exit
ts/estado.ts        espelho da configuração, histórico de leituras, layout salvo
ts/graficos.ts      gauge, barra, rosa dos ventos, histograma simples e sobreposto (SVG)
ts/blocos.ts        blocos customizáveis: catálogo, inclusão, movimentação, remoção
ts/admin.ts         área administrativa
ts/app.ts           login, navegação, consulta periódica, página de histórico
servidor/           simulador fornecido (sem alterações)
```

## Onde cada quesito é atendido

| Quesito | Onde |
|---|---|
| 1. Gauge ou gráfico de barras | Blocos “Medidor (gauge)” e “Gráfico de barra” (`Graficos.gauge`, `Graficos.barra`) |
| 2. Área administrativa | Menu Administração: sensores (`aXEnable`, `aXtype`, `aXfreq`), rede e relógio (`addr`, `ntpserver`, `ntpenable`, `ntptime`), troca de senha demonstrativa, log de comandos |
| 3. Tecnologias | HTML, Bootstrap (grid, abas, modal, toasts, formulários), jQuery (DOM, eventos, `$.ajax`), TypeScript em modo `strict` |
| 4. Blocos de texto | Blocos “Bloco de texto”, “Destaque” e “Status da estação” |
| 5. Mapa | Bloco “Mapa da estação” (Google Maps incorporado; coordenadas editáveis na administração) |
| 6. Componentes do sistema | Barra de título, menu lateral, tela de login, logout (`exit`), alertas de conexão |
| 7. Blocos customizáveis | Botão “Editar blocos”: arrastar e soltar, setas ←/→, alteração de largura, remoção (✕); “+ Adicionar bloco” abre o catálogo. O layout fica salvo no navegador |

Além disso: histograma de série simples e de séries sobrepostas (barras + linha, com dois eixos),
página de séries históricas com resumo e exportação CSV, e direção do vento em rosa dos ventos.

## Decisões de projeto

- **Conversão dos valores.** O simulador devolve leituras brutas: 0 a 4095 nos sensores
  analógicos (ADC de 12 bits do ESP32) e 0/1 nos digitais. O painel converte linearmente para a
  grandeza escolhida, por exemplo temperatura de −10 a 50 °C e pressão de 950 a 1050 hPa
  (faixas em `ts/tipos.ts`).
- **Grandeza no painel x tipo na estação.** O protocolo não tem tipo para vento, então a
  grandeza exibida é configurada só no painel (coluna “Grandeza no painel”). Quando a grandeza
  tem tipo equivalente na estação, o tipo é sugerido automaticamente.
- **Espelho de configuração.** Não existe comando para ler a configuração da estação, então o
  painel guarda uma cópia que começa com os valores iniciais do simulador e é atualizada a cada
  `set` bem-sucedido. Se uma leitura volta `-5`, o painel marca o sensor como desabilitado.
- **Leituras aleatórias.** O simulador sorteia um valor novo a cada `get`; por isso as séries
  oscilam bastante. Isso vem do simulador, não do painel.
- **Intervalo de consulta.** As frequências `aXfreq` estão em minutos; para demonstração o
  painel consulta a cada 5 s (ajustável em Administração → Conta e estação).
- **Sessão.** O token fica no `sessionStorage` da aba. Se o servidor reiniciar, a próxima
  leitura recebe `-3` e o painel volta para o login.
