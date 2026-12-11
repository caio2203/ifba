// =============================================================
// Componentes gráficos em SVG (sem bibliotecas externas)
// =============================================================

const Graficos = {

    /** Medidor semicircular (gauge). pct entre 0 e 1. */
    gauge(pct: number, texto: string, unidade: string, minTxt: string, maxTxt: string): string {
        const p = Math.max(0, Math.min(1, pct)) * 100;
        // ponteiro: ângulo de 180° (esquerda) até 0° (direita)
        const ang = Math.PI * (1 - p / 100);
        const px = 100 + 62 * Math.cos(ang);
        const py = 100 - 62 * Math.sin(ang);
        return `
<svg class="gauge" viewBox="0 0 200 122" role="img" aria-label="${texto} ${unidade}">
  <path d="M 20 100 A 80 80 0 0 1 180 100" class="gauge-fundo" pathLength="100"/>
  <path d="M 20 100 A 80 80 0 0 1 180 100" class="gauge-valor" pathLength="100"
        stroke-dasharray="${p.toFixed(2)} 100"/>
  <line x1="100" y1="100" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" class="gauge-ponteiro"/>
  <circle cx="100" cy="100" r="5" class="gauge-centro"/>
  <text x="20" y="118" class="gauge-limite" text-anchor="middle">${minTxt}</text>
  <text x="180" y="118" class="gauge-limite" text-anchor="middle">${maxTxt}</text>
</svg>`;
    },

    /** Barra horizontal de progresso. */
    barra(pct: number): string {
        const p = Math.max(0, Math.min(1, pct)) * 100;
        return `<div class="medidor-barra" role="progressbar" aria-valuenow="${p.toFixed(0)}" aria-valuemin="0" aria-valuemax="100">
                    <div style="width:${p.toFixed(1)}%"></div></div>`;
    },

    /** Rosa dos ventos com seta na direção informada (0° = Norte). */
    bussola(graus: number | null): string {
        const seta = graus === null ? '' : `
  <g transform="rotate(${(graus - 90).toFixed(1)} 70 70)">
    <line x1="34" y1="70" x2="104" y2="70" class="bussola-seta"/>
    <polyline points="92,58 106,70 92,82" class="bussola-seta"/>
  </g>`;
        return `
<svg class="bussola" viewBox="0 0 140 140" role="img" aria-label="Direção do vento">
  <circle cx="70" cy="70" r="64" class="bussola-aro"/>
  <text x="70" y="22" text-anchor="middle">N</text>
  <text x="122" y="74" text-anchor="middle">L</text>
  <text x="70" y="126" text-anchor="middle">S</text>
  <text x="18" y="74" text-anchor="middle">O</text>${seta}
</svg>`;
    },

    /** Linha simples para miniaturas. */
    sparkline(leituras: Leitura[], g: Grandeza): string {
        if (leituras.length < 2) return '';
        const ult = leituras.slice(-30);
        const w = 200, h = 36;
        const pts = ult.map((l, i) => {
            const x = (i / (ult.length - 1)) * w;
            const y = h - 2 - ((l.valor - g.min) / (g.max - g.min || 1)) * (h - 4);
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        }).join(' ');
        return `<svg class="sparkline" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="${pts}"/></svg>`;
    },

    /**
     * Histograma de série temporal. Uma série em barras e,
     * opcionalmente, uma segunda sobreposta em linha (eixo à direita).
     */
    serie(s1: Leitura[], g1: Grandeza, s2?: Leitura[], g2?: Grandeza, pontos = 40, W = 640): string {
        if (s1.length === 0 && (!s2 || s2.length === 0)) {
            return '<div class="grafico-vazio">Aguardando leituras…</div>';
        }
        const H = 240;
        const m = { e: 48, d: s2 ? 48 : 14, t: 12, b: 28 };
        const pw = W - m.e - m.d, ph = H - m.t - m.b;
        const a = s1.slice(-pontos);
        const b = s2 ? s2.slice(-pontos) : [];
        const n = Math.max(a.length, b.length, 1);
        const passo = pw / n;

        const escalaY = (v: number, g: Grandeza) =>
            m.t + ph - ((v - g.min) / (g.max - g.min || 1)) * ph;

        let svg = `<svg class="grafico" viewBox="0 0 ${W} ${H}" role="img">`;

        // grade e eixo esquerdo
        for (let i = 0; i <= 4; i++) {
            const y = m.t + (ph * i) / 4;
            const v1 = g1.max - ((g1.max - g1.min) * i) / 4;
            svg += `<line x1="${m.e}" x2="${W - m.d}" y1="${y}" y2="${y}" class="grade"/>`;
            svg += `<text x="${m.e - 6}" y="${y + 4}" text-anchor="end" class="eixo">${formatar(v1, { ...g1, casas: 0 })}</text>`;
            if (s2 && g2) {
                const v2 = g2.max - ((g2.max - g2.min) * i) / 4;
                svg += `<text x="${W - m.d + 6}" y="${y + 4}" class="eixo eixo-2">${formatar(v2, { ...g2, casas: 0 })}</text>`;
            }
        }

        // barras (série 1)
        a.forEach((l, i) => {
            const y = escalaY(l.valor, g1);
            const x = m.e + i * passo + passo * 0.15;
            svg += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(passo * 0.7).toFixed(1)}"
                     height="${(m.t + ph - y).toFixed(1)}" class="barra-serie"><title>${horaCurta(l.t)} — ${formatar(l.valor, g1)} ${g1.unidade}</title></rect>`;
        });

        // linha (série 2)
        if (b.length && g2) {
            const pts = b.map((l, i) => `${(m.e + i * passo + passo / 2).toFixed(1)},${escalaY(l.valor, g2).toFixed(1)}`).join(' ');
            svg += `<polyline points="${pts}" class="linha-serie"/>`;
            b.forEach((l, i) => {
                svg += `<circle cx="${(m.e + i * passo + passo / 2).toFixed(1)}" cy="${escalaY(l.valor, g2).toFixed(1)}" r="3" class="ponto-serie"><title>${horaCurta(l.t)} — ${formatar(l.valor, g2)} ${g2.unidade}</title></circle>`;
            });
        }

        // rótulos de tempo
        const ref = a.length ? a : b;
        if (ref.length) {
            svg += `<text x="${m.e}" y="${H - 8}" class="eixo">${horaCurta(ref[0].t)}</text>`;
            svg += `<text x="${W - m.d}" y="${H - 8}" text-anchor="end" class="eixo">${horaCurta(ref[ref.length - 1].t)}</text>`;
        }
        return svg + '</svg>';
    },
};
