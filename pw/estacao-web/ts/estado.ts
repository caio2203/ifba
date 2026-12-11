// =============================================================
// Estado da aplicação: configuração, histórico, layout
// =============================================================

const MAX_HISTORICO = 120;

/** Leitura segura do localStorage (pode falhar em alguns navegadores/contextos). */
function carregarLocal<T>(chave: string, padrao: T): T {
    try {
        const s = localStorage.getItem(chave);
        return s ? (JSON.parse(s) as T) : padrao;
    } catch {
        return padrao;
    }
}

function salvarLocal(chave: string, valor: unknown): void {
    try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* sem persistência */ }
}

/** Espelho da configuração da estação (o protocolo não tem comando de leitura de configuração). */
function configuracaoPadrao(): Record<string, string> {
    const c: Record<string, string> = { addr: '0x01', ntpenable: '1', ntpserver: '0x10', ntptime: '60' };
    for (let i = 1; i <= 10; i++) {
        c[`a${i}Enable`] = '1'; c[`a${i}type`] = '1'; c[`a${i}freq`] = '5';
    }
    for (let i = 1; i <= 2; i++) {
        c[`d${i}enable`] = '1'; c[`d${i}type`] = '1'; c[`d${i}freq`] = '5';
    }
    // tipos coerentes com o mapeamento padrão de grandezas
    c.a1type = '2'; c.a2type = '1'; c.a3type = '5'; c.a4type = '3'; c.a5type = '7';
    c.a8type = '4'; c.a9type = '6';
    return c;
}

/** Qual grandeza física cada sensor representa no painel. */
const MAPEAMENTO_PADRAO: Record<string, GrandezaId> = {
    a1: 'temperatura', a2: 'umidade', a3: 'pressao', a4: 'luminosidade', a5: 'uv',
    a6: 'vento_vel', a7: 'vento_dir', a8: 'temperatura', a9: 'umidade', a10: 'temperatura',
    d1: 'chuva', d2: 'estado',
};

const LAYOUT_PADRAO: Bloco[] = [
    { id: 'b1',  tipo: 'destaque',   sensores: ['a1'],       largura: 8 },
    { id: 'b2',  tipo: 'mapa',       sensores: [],           largura: 4 },
    { id: 'b3',  tipo: 'bussola',    sensores: ['a7', 'a6'], largura: 6 },
    { id: 'b4',  tipo: 'barra',      sensores: ['a2'],       largura: 3 },
    { id: 'b5',  tipo: 'texto',      sensores: ['a3'],       largura: 3 },
    { id: 'b6',  tipo: 'gauge',      sensores: ['a4'],       largura: 3 },
    { id: 'b7',  tipo: 'gauge',      sensores: ['a5'],       largura: 3 },
    { id: 'b8',  tipo: 'digital',    sensores: ['d1'],       largura: 3 },
    { id: 'b9',  tipo: 'estacao',    sensores: [],           largura: 3 },
    { id: 'b10', tipo: 'sobreposta', sensores: ['a1', 'a2'], largura: 8 },
    { id: 'b11', tipo: 'serie',      sensores: ['a3'],       largura: 4 },
];

interface Preferencias {
    nomeEstacao: string;
    latitude: number;
    longitude: number;
    intervalo: number; // segundos entre consultas do painel
}

const Estado = {
    api: null as EstacaoApi | null,
    usuario: '',
    senhaDemo: '', // usada apenas pela tela demonstrativa de troca de senha

    config: carregarLocal<Record<string, string>>('estacao.config', configuracaoPadrao()),
    mapeamento: carregarLocal<Record<string, GrandezaId>>('estacao.mapeamento', { ...MAPEAMENTO_PADRAO }),
    layout: carregarLocal<Bloco[]>('estacao.layout', LAYOUT_PADRAO.map(b => ({ ...b, sensores: [...b.sensores] }))),
    prefs: carregarLocal<Preferencias>('estacao.prefs', {
        nomeEstacao: 'Vitória da Conquista, BA',
        latitude: -14.8615,
        longitude: -40.8442,
        intervalo: 5,
    }),

    historico: {} as Record<string, Leitura[]>,
    status: {} as Record<string, StatusSensor>,
    ultimaAtualizacao: null as Date | null,
    totalLeituras: 0,
    falhasConexao: 0,

    salvarConfig(): void { salvarLocal('estacao.config', this.config); },
    salvarMapeamento(): void { salvarLocal('estacao.mapeamento', this.mapeamento); },
    salvarLayout(): void { salvarLocal('estacao.layout', this.layout); },
    salvarPrefs(): void { salvarLocal('estacao.prefs', this.prefs); },

    restaurarLayout(): void {
        this.layout = LAYOUT_PADRAO.map(b => ({ ...b, sensores: [...b.sensores] }));
        this.salvarLayout();
    },

    grandezaDe(sensor: string): Grandeza {
        const g = this.mapeamento[sensor];
        if (g && GRANDEZAS[g]) return GRANDEZAS[g];
        return sensor.startsWith('d') ? GRANDEZAS.estado : GRANDEZAS.temperatura;
    },

    /** Converte o valor bruto (0..4095 ou 0/1) para a grandeza física. */
    converter(sensor: string, bruto: number): number {
        const g = this.grandezaDe(sensor);
        if (g.digital || sensor.startsWith('d')) return bruto ? 1 : 0;
        return g.min + (bruto / ADC_MAX) * (g.max - g.min);
    },

    registrarLeitura(sensor: string, bruto: number): void {
        const lista = this.historico[sensor] ?? (this.historico[sensor] = []);
        lista.push({ t: Date.now(), bruto, valor: this.converter(sensor, bruto) });
        if (lista.length > MAX_HISTORICO) lista.shift();
        this.status[sensor] = 'ok';
        this.totalLeituras++;
    },

    /** Reconverte o histórico quando o mapeamento de grandeza muda. */
    reconverter(sensor: string): void {
        for (const l of this.historico[sensor] ?? []) l.valor = this.converter(sensor, l.bruto);
    },

    ultima(sensor: string): Leitura | undefined {
        const l = this.historico[sensor];
        return l && l.length ? l[l.length - 1] : undefined;
    },

    habilitado(sensor: string): boolean {
        const chave = sensor.startsWith('a') ? `${sensor}Enable` : `${sensor}enable`;
        return this.config[chave] === '1';
    },
};

// ---------- utilitários de formatação ----------

function formatar(valor: number, g: Grandeza): string {
    return valor.toLocaleString('pt-BR', { minimumFractionDigits: g.casas, maximumFractionDigits: g.casas });
}

function horaCurta(d: Date | number): string {
    return new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function escaparHtml(s: string): string {
    return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

function rotuloSensor(sensor: string): string {
    const info = SENSORES.find(s => s.id === sensor);
    const tipo = sensor.startsWith('a') ? 'Analógico' : 'Digital';
    return `${tipo} ${sensor.substring(1)} · GPIO ${info ? info.gpio : '?'}`;
}
