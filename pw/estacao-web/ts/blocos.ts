// =============================================================
// Blocos customizáveis do painel: catálogo, renderização,
// inclusão, movimentação (arrastar e soltar) e remoção
// =============================================================

interface ItemCatalogo {
    nome: string;
    descricao: string;
    sensores: string[];               // rótulos de cada sensor exigido
    aceita: (sensor: string, i: number) => boolean;
    largura: number;
}

const analogico = (s: string) => s.startsWith('a');
const digital = (s: string) => s.startsWith('d');

const CATALOGO: Record<TipoBloco, ItemCatalogo> = {
    destaque:   { nome: 'Destaque',               descricao: 'Valor principal em evidência, com mínima, máxima e média.', sensores: ['Sensor'], aceita: analogico, largura: 8 },
    texto:      { nome: 'Bloco de texto',         descricao: 'Leitura instantânea em texto, com mín./máx. da sessão.',     sensores: ['Sensor'], aceita: () => true, largura: 3 },
    gauge:      { nome: 'Medidor (gauge)',        descricao: 'Medidor semicircular para valores numéricos.',              sensores: ['Sensor'], aceita: analogico, largura: 3 },
    barra:      { nome: 'Gráfico de barra',       descricao: 'Barra horizontal proporcional à faixa do sensor.',          sensores: ['Sensor'], aceita: analogico, largura: 3 },
    bussola:    { nome: 'Vento',                  descricao: 'Direção (rosa dos ventos) e velocidade do vento.',          sensores: ['Sensor de direção', 'Sensor de velocidade'], aceita: analogico, largura: 6 },
    digital:    { nome: 'Sensor digital',         descricao: 'Estado de um sensor digital (0/1).',                        sensores: ['Sensor digital'], aceita: digital, largura: 3 },
    serie:      { nome: 'Histograma',             descricao: 'Série temporal de um sensor em barras.',                    sensores: ['Sensor'], aceita: analogico, largura: 6 },
    sobreposta: { nome: 'Séries sobrepostas',     descricao: 'Duas séries no mesmo gráfico: barras e linha.',             sensores: ['Série em barras', 'Série em linha'], aceita: analogico, largura: 8 },
    mapa:       { nome: 'Mapa da estação',        descricao: 'Localização da estação no Google Maps.',                    sensores: [], aceita: () => false, largura: 4 },
    estacao:    { nome: 'Status da estação',      descricao: 'Conexão, endereço LoRa, NTP e sensores ativos.',            sensores: [], aceita: () => false, largura: 3 },
};

const LARGURAS = [3, 4, 6, 8, 12];

const Blocos = {
    editando: false,
    arrastando: null as string | null,

    // ---------------------------------------------------------
    // Renderização
    // ---------------------------------------------------------

    classesColuna(largura: number): string {
        if (largura <= 3) return `col-12 col-sm-6 col-xl-${largura}`;
        if (largura <= 6) return `col-12 col-xl-${largura}`;
        return `col-12 col-xl-${largura}`;
    },

    /** Monta o grid inteiro (usado quando o layout muda). */
    renderizar(): void {
        const $grid = $('#grade-blocos').empty();
        if (Estado.layout.length === 0) {
            $grid.append(`<div class="col-12"><div class="bloco bloco-vazio">
                Nenhum bloco no painel. Use <strong>Adicionar bloco</strong> para montar o seu.</div></div>`);
        }
        for (const b of Estado.layout) {
            const $col = $(`<div class="${this.classesColuna(b.largura)} bloco-col" data-id="${b.id}"></div>`);
            const $sec = $(`<section class="bloco bloco-${b.tipo}" aria-label="${CATALOGO[b.tipo].nome}"></section>`);
            $sec.append(this.ferramentas(b));
            $sec.append(`<div class="bloco-corpo">${this.corpo(b)}</div>`);
            $col.append($sec);
            $grid.append($col);
        }
        this.aplicarModoEdicao();
    },

    /** Atualiza só o conteúdo dos blocos (a cada nova leitura). */
    atualizar(): void {
        for (const b of Estado.layout) {
            if (b.tipo === 'mapa') continue; // evita recarregar o iframe
            $(`.bloco-col[data-id="${b.id}"] .bloco-corpo`).html(this.corpo(b));
        }
    },

    ferramentas(b: Bloco): string {
        return `<div class="bloco-ferramentas">
            <span class="alca" title="Arraste para mover">⠿ ${CATALOGO[b.tipo].nome}</span>
            <span class="ms-auto d-flex gap-1">
              <button class="btn-ferr" data-acao="esq" title="Mover para trás" aria-label="Mover para trás">←</button>
              <button class="btn-ferr" data-acao="dir" title="Mover para frente" aria-label="Mover para frente">→</button>
              <button class="btn-ferr" data-acao="largura" title="Alterar largura" aria-label="Alterar largura">${b.largura}/12</button>
              <button class="btn-ferr btn-remover" data-acao="remover" title="Remover bloco" aria-label="Remover bloco">✕</button>
            </span></div>`;
    },

    /** Mensagem quando o sensor não tem leitura válida. */
    aviso(sensor: string): string | null {
        const st = Estado.status[sensor] ?? 'aguardando';
        if (st === 'ok' && Estado.ultima(sensor)) return null;
        if (st === 'desabilitado') {
            return `<div class="aviso-sensor">Sensor <strong>${sensor.toUpperCase()}</strong> desabilitado na estação (código -5).
                    <a href="#" class="ir-admin">Habilitar na administração</a></div>`;
        }
        if (st === 'erro') return `<div class="aviso-sensor">Falha na leitura de ${sensor.toUpperCase()}.</div>`;
        return `<div class="aviso-sensor">Aguardando leitura de ${sensor.toUpperCase()}…</div>`;
    },

    estatisticas(sensor: string): { min: number; max: number; media: number } | null {
        const h = Estado.historico[sensor];
        if (!h || h.length === 0) return null;
        let min = Infinity, max = -Infinity, soma = 0;
        for (const l of h) { min = Math.min(min, l.valor); max = Math.max(max, l.valor); soma += l.valor; }
        return { min, max, media: soma / h.length };
    },

    rotulo(texto: string, sensor?: string): string {
        return `<div class="rotulo">${escaparHtml(texto)}${sensor ? ` <span class="rotulo-sensor">${sensor.toUpperCase()}</span>` : ''}</div>`;
    },

    corpo(b: Bloco): string {
        switch (b.tipo) {
            case 'destaque': return this.corpoDestaque(b.sensores[0]);
            case 'texto': return this.corpoTexto(b.sensores[0]);
            case 'gauge': return this.corpoGauge(b.sensores[0]);
            case 'barra': return this.corpoBarra(b.sensores[0]);
            case 'bussola': return this.corpoBussola(b.sensores[0], b.sensores[1]);
            case 'digital': return this.corpoDigital(b.sensores[0]);
            case 'serie': return this.corpoSerie(b.sensores[0], b.largura);
            case 'sobreposta': return this.corpoSobreposta(b.sensores[0], b.sensores[1], b.largura);
            case 'mapa': return this.corpoMapa();
            case 'estacao': return this.corpoEstacao();
        }
    },

    corpoDestaque(s: string): string {
        const g = Estado.grandezaDe(s);
        const topo = this.rotulo(`${g.nome} atual`, s);
        const av = this.aviso(s);
        if (av) return topo + av;
        const u = Estado.ultima(s)!;
        const e = this.estatisticas(s)!;
        const caixa = (nome: string, v: number) =>
            `<div class="col-4"><div class="destaque-caixa"><div class="rotulo">${nome}</div>
             <div class="destaque-caixa-valor">${formatar(v, g)}${g.unidade}</div></div></div>`;
        return `${topo}
            <div class="destaque-linha">
              <div><span class="destaque-valor">${formatar(u.valor, g)}</span><span class="destaque-unidade">${g.unidade}</span></div>
              <div class="destaque-info">${descrever(g, u.valor)}<br><small>${rotuloSensor(s)} · ${horaCurta(u.t)}</small></div>
            </div>
            <div class="row g-2 g-md-3">${caixa('Mínima', e.min)}${caixa('Máxima', e.max)}${caixa('Média', e.media)}</div>`;
    },

    corpoTexto(s: string): string {
        const g = Estado.grandezaDe(s);
        const topo = this.rotulo(g.nome, s);
        const av = this.aviso(s);
        if (av) return topo + av;
        const u = Estado.ultima(s)!;
        if (g.digital) {
            return `${topo}<div class="valor-grande">${g.rotulos![u.valor ? 1 : 0]}</div>
                    <div class="texto-suave">${rotuloSensor(s)}</div>`;
        }
        const e = this.estatisticas(s)!;
        return `${topo}
            <div class="valor-grande">${formatar(u.valor, g)} <span class="unidade">${g.unidade}</span></div>
            <div class="texto-suave">${descrever(g, u.valor)}</div>
            <div class="texto-suave mt-2">Mín. ${formatar(e.min, g)} · Máx. ${formatar(e.max, g)} ${g.unidade}</div>
            ${Graficos.sparkline(Estado.historico[s], g)}`;
    },

    corpoGauge(s: string): string {
        const g = Estado.grandezaDe(s);
        const topo = this.rotulo(g.nome, s);
        const av = this.aviso(s);
        if (av) return topo + av;
        const u = Estado.ultima(s)!;
        const pct = (u.valor - g.min) / (g.max - g.min);
        return `${topo}
            ${Graficos.gauge(pct, formatar(u.valor, g), g.unidade, formatar(g.min, { ...g, casas: 0 }), formatar(g.max, { ...g, casas: 0 }))}
            <div class="gauge-leitura">${formatar(u.valor, g)} <span class="unidade">${g.unidade}</span></div>
            <div class="texto-suave text-center">${descrever(g, u.valor)}</div>`;
    },

    corpoBarra(s: string): string {
        const g = Estado.grandezaDe(s);
        const topo = this.rotulo(g.nome, s);
        const av = this.aviso(s);
        if (av) return topo + av;
        const u = Estado.ultima(s)!;
        const pct = (u.valor - g.min) / (g.max - g.min);
        return `${topo}
            <div class="valor-grande">${formatar(u.valor, g)} <span class="unidade">${g.unidade}</span></div>
            ${Graficos.barra(pct)}
            <div class="d-flex justify-content-between texto-mini"><span>${formatar(g.min, { ...g, casas: 0 })}</span><span>${formatar(g.max, { ...g, casas: 0 })}</span></div>
            <div class="texto-suave mt-2">${descrever(g, u.valor)}</div>`;
    },

    corpoBussola(sDir: string, sVel: string): string {
        const gd = Estado.grandezaDe(sDir), gv = Estado.grandezaDe(sVel);
        const ud = Estado.status[sDir] === 'ok' ? Estado.ultima(sDir) : undefined;
        const uv = Estado.status[sVel] === 'ok' ? Estado.ultima(sVel) : undefined;
        const vel = uv
            ? `<div class="valor-grande">${formatar(uv.valor, gv)} <span class="unidade">${gv.unidade}</span></div><div class="texto-suave">${descrever(gv, uv.valor)}</div>`
            : this.aviso(sVel);
        const dir = ud
            ? `<div class="valor-grande">${pontoCardeal(ud.valor)} <span class="unidade">${formatar(ud.valor, gd)}°</span></div><div class="texto-suave">Vindo do ${nomeCardeal(ud.valor)}</div>`
            : this.aviso(sDir);
        return `<div class="row g-3">
              <div class="col-6">${this.rotulo('Velocidade do vento', sVel)}${vel}</div>
              <div class="col-6">${this.rotulo('Direção do vento', sDir)}${dir}</div>
            </div>
            <div class="mt-3">${Graficos.bussola(ud ? ud.valor : null)}</div>`;
    },

    corpoDigital(s: string): string {
        const g = Estado.grandezaDe(s);
        const topo = this.rotulo(g.nome, s);
        const av = this.aviso(s);
        if (av) return topo + av;
        const h = Estado.historico[s];
        const u = h[h.length - 1];
        let desde = h[0].t;
        for (let i = h.length - 1; i > 0; i--) {
            if (h[i - 1].bruto !== u.bruto) { desde = h[i].t; break; }
        }
        const rot = g.rotulos ?? ['0', '1'];
        return `${topo}
            <div class="digital-estado ${u.valor ? 'ativo' : ''}"><span class="indicador"></span>${rot[u.valor ? 1 : 0]}</div>
            <div class="texto-suave">Nesse estado desde ${horaCurta(desde)}</div>
            <div class="texto-suave">${rotuloSensor(s)}</div>`;
    },

    corpoSerie(s: string, largura: number): string {
        const g = Estado.grandezaDe(s);
        return `${this.rotulo(`Histórico — ${g.nome} (${g.unidade || 'índice'})`, s)}
                ${Graficos.serie(Estado.historico[s] ?? [], g, undefined, undefined, largura <= 4 ? 20 : 40, largura <= 4 ? 380 : 640)}`;
    },

    corpoSobreposta(s1: string, s2: string, largura: number): string {
        const g1 = Estado.grandezaDe(s1), g2 = Estado.grandezaDe(s2);
        return `<div class="d-flex flex-wrap align-items-center gap-3 mb-1">
                  ${this.rotulo('Séries sobrepostas')}
                  <span class="legenda"><i class="leg-barra"></i>${g1.nome} (${s1.toUpperCase()}, ${g1.unidade})</span>
                  <span class="legenda"><i class="leg-linha"></i>${g2.nome} (${s2.toUpperCase()}, ${g2.unidade})</span>
                </div>
                ${Graficos.serie(Estado.historico[s1] ?? [], g1, Estado.historico[s2] ?? [], g2, largura <= 4 ? 20 : 40, largura <= 4 ? 380 : 640)}`;
    },

    corpoMapa(): string {
        const p = Estado.prefs;
        const q = `${p.latitude},${p.longitude}`;
        return `${this.rotulo('Localização da estação')}
            <div class="mapa-moldura">
              <iframe title="Mapa da estação" loading="lazy" referrerpolicy="no-referrer-when-downgrade"
                src="https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=14&output=embed"></iframe>
            </div>
            <div class="texto-suave mt-2">${escaparHtml(p.nomeEstacao)} · ${p.latitude.toFixed(4)}, ${p.longitude.toFixed(4)}</div>`;
    },

    corpoEstacao(): string {
        const c = Estado.config;
        const ativos = SENSORES.filter(s => Estado.habilitado(s.id)).length;
        const conectado = Estado.falhasConexao === 0;
        const linha = (k: string, v: string) => `<div class="kv"><span>${k}</span><strong>${v}</strong></div>`;
        return `${this.rotulo('Status da estação')}
            <div class="digital-estado ${conectado ? 'ativo' : 'falha'}"><span class="indicador"></span>${conectado ? 'Conectada' : 'Sem resposta'}</div>
            ${linha('Endereço LoRa', c.addr)}
            ${linha('NTP', c.ntpenable === '1' ? `ativo · ${c.ntpserver} · ${c.ntptime} min` : 'desativado')}
            ${linha('Sensores ativos', `${ativos} de ${SENSORES.length}`)}
            ${linha('Leituras na sessão', String(Estado.totalLeituras))}
            ${linha('Última atualização', Estado.ultimaAtualizacao ? horaCurta(Estado.ultimaAtualizacao) : '—')}`;
    },

    // ---------------------------------------------------------
    // Edição: mover, redimensionar, remover, arrastar
    // ---------------------------------------------------------

    alternarEdicao(): void {
        this.editando = !this.editando;
        this.aplicarModoEdicao();
    },

    aplicarModoEdicao(): void {
        $('body').toggleClass('modo-edicao', this.editando);
        $('.bloco-col').attr('draggable', this.editando ? 'true' : 'false');
        $('#btn-editar').toggleClass('active', this.editando)
            .attr('aria-pressed', String(this.editando))
            .text(this.editando ? 'Concluir edição' : 'Editar blocos');
    },

    indice(id: string): number { return Estado.layout.findIndex(b => b.id === id); },

    mover(id: string, delta: number): void {
        const i = this.indice(id), j = i + delta;
        if (i < 0 || j < 0 || j >= Estado.layout.length) return;
        const [b] = Estado.layout.splice(i, 1);
        Estado.layout.splice(j, 0, b);
        this.salvarERenderizar();
    },

    moverPara(id: string, alvo: string, depois: boolean): void {
        if (id === alvo) return;
        const i = this.indice(id);
        if (i < 0) return;
        const [b] = Estado.layout.splice(i, 1);
        let j = this.indice(alvo);
        if (j < 0) { Estado.layout.splice(i, 0, b); return; }
        if (depois) j++;
        Estado.layout.splice(j, 0, b);
        this.salvarERenderizar();
    },

    alternarLargura(id: string): void {
        const b = Estado.layout[this.indice(id)];
        if (!b) return;
        const k = LARGURAS.indexOf(b.largura);
        b.largura = LARGURAS[(k + 1) % LARGURAS.length];
        this.salvarERenderizar();
    },

    remover(id: string): void {
        const i = this.indice(id);
        if (i < 0) return;
        const nome = CATALOGO[Estado.layout[i].tipo].nome;
        Estado.layout.splice(i, 1);
        this.salvarERenderizar();
        App.toast(`Bloco “${nome}” removido.`);
    },

    adicionar(tipo: TipoBloco, sensores: string[], largura: number): void {
        Estado.layout.push({ id: 'b' + Date.now().toString(36), tipo, sensores, largura });
        this.salvarERenderizar();
        App.toast(`Bloco “${CATALOGO[tipo].nome}” adicionado ao final do painel.`);
    },

    salvarERenderizar(): void {
        Estado.salvarLayout();
        this.renderizar();
    },

    /** Descarta blocos salvos no navegador que não são mais reconhecidos (ex.: tipo removido em outra versão). */
    validarLayoutSalvo(): void {
        if (!Array.isArray(Estado.layout)) { Estado.restaurarLayout(); return; }
        const valido = (b: Bloco) => !!b && typeof b.id === 'string' && b.tipo in CATALOGO
            && Array.isArray(b.sensores) && b.sensores.length === CATALOGO[b.tipo].sensores.length
            && b.sensores.every(s => SENSORES.some(x => x.id === s));
        const filtrado = Estado.layout.filter(valido);
        for (const b of filtrado) if (!LARGURAS.includes(b.largura)) b.largura = CATALOGO[b.tipo].largura;
        if (filtrado.length !== Estado.layout.length) {
            Estado.layout = filtrado;
            Estado.salvarLayout();
        }
    },

    /** Liga os eventos (uma única vez, por delegação). */
    iniciar(): void {
        this.validarLayoutSalvo();
        const $grid = $('#grade-blocos');

        $grid.on('click', '.btn-ferr', (ev) => {
            const id = $(ev.currentTarget).closest('.bloco-col').data('id') as string;
            const acao = $(ev.currentTarget).data('acao') as string;
            if (acao === 'esq') this.mover(id, -1);
            else if (acao === 'dir') this.mover(id, 1);
            else if (acao === 'largura') this.alternarLargura(id);
            else if (acao === 'remover') this.remover(id);
        });

        $grid.on('click', '.ir-admin', (ev) => { ev.preventDefault(); App.navegar('admin'); });

        // ---- arrastar e soltar (HTML5 drag and drop com jQuery) ----
        $grid.on('dragstart', '.bloco-col', (ev) => {
            if (!this.editando) return;
            this.arrastando = $(ev.currentTarget).data('id') as string;
            $(ev.currentTarget).addClass('arrastando');
            const dt = (ev.originalEvent as DragEvent).dataTransfer;
            if (dt) { dt.effectAllowed = 'move'; dt.setData('text/plain', this.arrastando); }
        });

        $grid.on('dragend', '.bloco-col', () => {
            this.arrastando = null;
            $('.bloco-col').removeClass('arrastando alvo-antes alvo-depois');
        });

        $grid.on('dragover', '.bloco-col', (ev) => {
            if (!this.arrastando) return;
            ev.preventDefault();
            const $alvo = $(ev.currentTarget);
            const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
            const oe = ev.originalEvent as DragEvent;
            const depois = oe.clientX > r.left + r.width / 2;
            $('.bloco-col').not($alvo).removeClass('alvo-antes alvo-depois');
            $alvo.toggleClass('alvo-depois', depois).toggleClass('alvo-antes', !depois);
        });

        $grid.on('drop', '.bloco-col', (ev) => {
            ev.preventDefault();
            if (!this.arrastando) return;
            const alvo = $(ev.currentTarget).data('id') as string;
            const depois = $(ev.currentTarget).hasClass('alvo-depois');
            const id = this.arrastando;
            this.arrastando = null;
            this.moverPara(id, alvo, depois);
        });

        // ---- modal de inclusão ----
        const $tipo = $('#novo-tipo');
        for (const [k, item] of Object.entries(CATALOGO)) {
            $tipo.append(`<option value="${k}">${item.nome}</option>`);
        }
        $tipo.on('change', () => this.prepararFormulario());
        $('#form-novo-bloco').on('submit', (ev) => {
            ev.preventDefault();
            const tipo = $tipo.val() as TipoBloco;
            const sensores = $('#novo-sensores select').map((_, el) => $(el).val() as string).get();
            const largura = parseInt($('#novo-largura').val() as string, 10);
            this.adicionar(tipo, sensores, largura);
            bootstrap.Modal.getOrCreateInstance(document.getElementById('modal-bloco')).hide();
        });
        $('#modal-bloco').on('show.bs.modal', () => this.prepararFormulario());
    },

    prepararFormulario(): void {
        const tipo = $('#novo-tipo').val() as TipoBloco;
        const item = CATALOGO[tipo];
        $('#novo-descricao').text(item.descricao);
        $('#novo-largura').val(String(item.largura));
        const $s = $('#novo-sensores').empty();
        item.sensores.forEach((rot, i) => {
            const opcoes = SENSORES.filter(s => item.aceita(s.id, i)).map(s => {
                const g = Estado.grandezaDe(s.id);
                const pref = (tipo === 'bussola' && i === 0 && g.id === 'vento_dir')
                    || (tipo === 'bussola' && i === 1 && g.id === 'vento_vel');
                return `<option value="${s.id}" ${pref ? 'selected' : ''}>${s.id.toUpperCase()} — ${g.nome}</option>`;
            }).join('');
            $s.append(`<div class="mb-3"><label class="form-label">${rot}</label>
                       <select class="form-select" required>${opcoes}</select></div>`);
        });
    },
};

// ---------- textos descritivos ----------

function descrever(g: Grandeza, v: number): string {
    switch (g.id) {
        case 'temperatura': return v < 15 ? 'Frio' : v < 26 ? 'Agradável' : v < 32 ? 'Quente' : 'Muito quente';
        case 'umidade': return v < 30 ? 'Ar seco' : v < 60 ? 'Faixa confortável' : 'Ar úmido';
        case 'pressao': return v < 1000 ? 'Abaixo da faixa normal' : v <= 1025 ? 'Dentro da faixa normal' : 'Acima da faixa normal';
        case 'luminosidade': return v < 20 ? 'Pouca luz' : v < 60 ? 'Luz moderada' : 'Muita luz';
        case 'uv': return v < 3 ? 'Baixo' : v < 6 ? 'Moderado' : v < 8 ? 'Alto' : 'Muito alto';
        case 'vento_vel': return v < 2 ? 'Calmaria' : v < 12 ? 'Brisa leve' : v < 29 ? 'Brisa moderada' : v < 50 ? 'Vento forte' : 'Ventania';
        case 'vento_dir': return `Vindo do ${nomeCardeal(v)}`;
        default: return '';
    }
}

const CARDEAIS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
const CARDEAIS_NOME = ['Norte', 'Nordeste', 'Leste', 'Sudeste', 'Sul', 'Sudoeste', 'Oeste', 'Noroeste'];
function pontoCardeal(g: number): string { return CARDEAIS[Math.round(((g % 360) + 360) % 360 / 45) % 8]; }
function nomeCardeal(g: number): string { return CARDEAIS_NOME[Math.round(((g % 360) + 360) % 360 / 45) % 8]; }
