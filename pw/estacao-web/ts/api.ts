// =============================================================
// Comunicação HTTP com a estação (simulador Java)
// Protocolo: /aut, /get, /set, /exit — respostas em texto puro
// =============================================================

class ErroConexao extends Error { }

class EstacaoApi {
    token: string | null = null;

    constructor(public url: string) { }

    /** Envia um comando GET e devolve o corpo da resposta (texto, sem espaços extras). */
    private comando(caminho: string, params: Record<string, string>): Promise<string> {
        const url = this.url.replace(/\/+$/, '') + caminho;
        return new Promise((resolve, reject) => {
            $.ajax({ url, data: params, method: 'GET', dataType: 'text', cache: false, timeout: 5000 })
                .done((texto: string) => resolve(String(texto).trim()))
                .fail(() => reject(new ErroConexao(`Sem resposta de ${url}`)));
        });
    }

    /** aut: devolve '1' e guarda o token, ou o código de erro. */
    async autenticar(usuario: string, senha: string): Promise<string> {
        const r = await this.comando('/aut', { usuario, senha });
        const linhas = r.split(/\r?\n/);
        if (linhas[0] === '1') {
            const linhaToken = linhas.find(l => l.startsWith('TOKEN='));
            this.token = linhaToken ? linhaToken.substring(6) : null;
            Log.registrar(`aut usuario=${usuario}`, '1');
            return '1';
        }
        Log.registrar(`aut usuario=${usuario}`, linhas[0]);
        return linhas[0];
    }

    /** get: devolve { valor } (resposta 'v123') ou { erro } com o código. */
    async ler(sensor: string): Promise<{ valor?: number; erro?: string }> {
        const r = await this.comando('/get', { token: this.token ?? '', sensor });
        if (r.startsWith('v')) {
            const n = parseInt(r.substring(1), 10);
            if (!isNaN(n)) return { valor: n };
        }
        return { erro: r };
    }

    /** set: devolve o código de retorno. */
    async ajustar(parametro: string, valor: string): Promise<string> {
        const r = await this.comando('/set', { token: this.token ?? '', parametro, valor });
        Log.registrar(`set ${parametro}=${valor}`, r);
        return r;
    }

    /** exit: encerra a sessão. */
    async sair(): Promise<string> {
        const r = await this.comando('/exit', { token: this.token ?? '' });
        Log.registrar('exit', r);
        this.token = null;
        return r;
    }
}

/** Registro dos comandos enviados (exibido na área administrativa). */
const Log = {
    itens: [] as RegistroLog[],
    aoMudar: null as (() => void) | null,

    registrar(comando: string, resposta: string): void {
        this.itens.unshift({ hora: new Date(), comando, resposta, ok: resposta === '1' || resposta.startsWith('v') });
        if (this.itens.length > 200) this.itens.pop();
        if (this.aoMudar) this.aoMudar();
    },
};
