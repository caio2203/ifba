"use strict";
// =============================================================
// Aplicação: login, navegação, consulta periódica, histórico
// =============================================================
const App = {
    timer: null,
    pausado: false,
    consultando: false,
    pagina: 'painel',
    iniciar() {
        var _a;
        Blocos.iniciar();
        Admin.iniciar();
        this.ligarEventos();
        this.prepararHistorico();
        // sessão aberta anteriormente nesta aba
        let sessao = null;
        try {
            sessao = JSON.parse((_a = sessionStorage.getItem('estacao.sessao')) !== null && _a !== void 0 ? _a : 'null');
        }
        catch (_b) {
            sessao = null;
        }
        if (sessao) {
            Estado.api = new EstacaoApi(sessao.url);
            Estado.api.token = sessao.token;
            Estado.usuario = sessao.usuario;
            this.entrar();
        }
        else {
            this.mostrarLogin();
        }
    },
    ligarEventos() {
        $('#form-login').on('submit', (ev) => { ev.preventDefault(); this.autenticar(); });
        $('[data-pagina]').on('click', (ev) => {
            ev.preventDefault();
            this.navegar($(ev.currentTarget).data('pagina'));
        });
        $('#btn-editar').on('click', () => Blocos.alternarEdicao());
        $('#btn-pausar').on('click', () => this.alternarPausa());
        $('#btn-sair').on('click', () => this.sair());
        $('#btn-menu').on('click', () => $('body').toggleClass('menu-aberto'));
        $('#lista-sensores').on('click', 'button', (ev) => {
            const sensor = $(ev.currentTarget).data('sensor');
            if ($(`#hist-s1 option[value="${sensor}"]`).length)
                $('#hist-s1').val(sensor);
            $('#hist-s2').val('');
            this.navegar('historico');
        });
    },
    // ---------------------------------------------------------
    // Autenticação
    // ---------------------------------------------------------
    mostrarLogin() {
        $('#app').addClass('d-none');
        $('#tela-login').removeClass('d-none');
        $('#login-usuario').trigger('focus');
    },
    async autenticar() {
        const url = String($('#login-url').val()).trim();
        const usuario = String($('#login-usuario').val()).trim();
        const senha = String($('#login-senha').val());
        const $erro = $('#login-erro').addClass('d-none');
        const $btn = $('#btn-entrar').prop('disabled', true).text('Conectando…');
        const api = new EstacaoApi(url);
        try {
            const r = await api.autenticar(usuario, senha);
            if (r === '1' && api.token) {
                Estado.api = api;
                Estado.usuario = usuario;
                Estado.senhaDemo = senha;
                try {
                    sessionStorage.setItem('estacao.sessao', JSON.stringify({ url, token: api.token, usuario }));
                }
                catch (_a) { /* ok */ }
                $('#form-login')[0].reset();
                $('#login-url').val(url);
                this.entrar();
            }
            else {
                const msg = r === '-1' ? 'Usuário ou senha incorretos.' : r === '-2' ? 'Informe usuário e senha.' : `Resposta inesperada: ${r}`;
                $erro.text(`${msg} (código ${r})`).removeClass('d-none');
            }
        }
        catch (_b) {
            $erro.text(`Não foi possível falar com a estação em ${url}. Verifique se o servidor Java está em execução.`).removeClass('d-none');
        }
        finally {
            $btn.prop('disabled', false).text('Entrar');
        }
    },
    entrar() {
        $('#tela-login').addClass('d-none');
        $('#app').removeClass('d-none');
        $('#usuario-logado').text(Estado.usuario);
        $('#url-estacao').text(Estado.api ? Estado.api.url : '');
        this.atualizarCabecalho();
        Blocos.renderizar();
        this.atualizarLateral();
        this.navegar('painel');
        this.iniciarConsulta();
    },
    async sair() {
        this.pararConsulta();
        try {
            if (Estado.api)
                await Estado.api.sair();
        }
        catch (_a) { /* estação fora do ar: encerra localmente */ }
        this.encerrarLocal();
        this.toast('Sessão encerrada.');
    },
    sessaoExpirada() {
        this.pararConsulta();
        this.encerrarLocal();
        $('#login-erro').text('A sessão não é mais válida na estação (código -3). Entre novamente.').removeClass('d-none');
    },
    encerrarLocal() {
        Estado.api = null;
        Estado.historico = {};
        Estado.status = {};
        Estado.totalLeituras = 0;
        try {
            sessionStorage.removeItem('estacao.sessao');
        }
        catch (_a) { /* ok */ }
        this.mostrarLogin();
    },
    // ---------------------------------------------------------
    // Navegação
    // ---------------------------------------------------------
    navegar(p) {
        this.pagina = p;
        $('.pagina').addClass('d-none');
        $(`#pagina-${p}`).removeClass('d-none');
        $('[data-pagina]').removeClass('ativo').removeAttr('aria-current');
        $(`[data-pagina="${p}"]`).addClass('ativo').attr('aria-current', 'page');
        $('#acoes-painel').toggleClass('d-none', p !== 'painel');
        $('body').removeClass('menu-aberto');
        if (p === 'admin')
            Admin.renderizar();
        if (p === 'historico')
            this.renderizarHistorico();
        if (p !== 'painel' && Blocos.editando)
            Blocos.alternarEdicao();
    },
    // ---------------------------------------------------------
    // Consulta periódica dos sensores
    // ---------------------------------------------------------
    iniciarConsulta() {
        this.pararConsulta();
        if (!this.pausado)
            this.consultar();
        this.timer = window.setInterval(() => { if (!this.pausado)
            this.consultar(); }, Estado.prefs.intervalo * 1000);
    },
    pararConsulta() {
        if (this.timer !== null)
            window.clearInterval(this.timer);
        this.timer = null;
    },
    alternarPausa() {
        this.pausado = !this.pausado;
        $('#btn-pausar').text(this.pausado ? 'Retomar leituras' : 'Pausar leituras').toggleClass('active', this.pausado);
        this.atualizarCabecalho();
    },
    async consultar() {
        const api = Estado.api;
        if (!api || this.consultando)
            return;
        this.consultando = true;
        try {
            const resultados = await Promise.all(SENSORES.map(s => api.ler(s.id).then(r => ({ id: s.id, r })).catch(() => null)));
            if (Estado.api !== api)
                return; // usuário saiu durante a consulta
            if (resultados.every(x => x === null)) {
                Estado.falhasConexao++;
                $('#alerta-conexao').removeClass('d-none');
            }
            else {
                Estado.falhasConexao = 0;
                $('#alerta-conexao').addClass('d-none');
                for (const x of resultados) {
                    if (!x)
                        continue;
                    // a resposta da leitura revela se o sensor está habilitado: mantém o espelho coerente
                    const chave = x.id.startsWith('a') ? `${x.id}Enable` : `${x.id}enable`;
                    if (x.r.valor !== undefined) {
                        Estado.registrarLeitura(x.id, x.r.valor);
                        Estado.config[chave] = '1';
                    }
                    else if (x.r.erro === '-3') {
                        this.sessaoExpirada();
                        return;
                    }
                    else if (x.r.erro === '-5') {
                        Estado.status[x.id] = 'desabilitado';
                        Estado.config[chave] = '0';
                    }
                    else
                        Estado.status[x.id] = 'erro';
                }
                Estado.salvarConfig();
                Estado.ultimaAtualizacao = new Date();
            }
            Blocos.atualizar();
            this.atualizarLateral();
            this.atualizarCabecalho();
            if (this.pagina === 'historico')
                this.renderizarHistorico();
        }
        finally {
            this.consultando = false;
        }
    },
    // ---------------------------------------------------------
    // Cabeçalho e barra lateral
    // ---------------------------------------------------------
    atualizarCabecalho() {
        $('#nome-estacao').text(Estado.prefs.nomeEstacao);
        const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        const at = Estado.ultimaAtualizacao ? ` · atualizado às ${horaCurta(Estado.ultimaAtualizacao)}` : '';
        const pausa = this.pausado ? ' · leituras pausadas' : '';
        $('#data-atual').text(hoje.charAt(0).toUpperCase() + hoje.slice(1) + at + pausa);
    },
    atualizarLateral() {
        var _a;
        const $l = $('#lista-sensores').empty();
        for (const s of SENSORES) {
            const g = Estado.grandezaDe(s.id);
            const u = Estado.ultima(s.id);
            const st = (_a = Estado.status[s.id]) !== null && _a !== void 0 ? _a : 'aguardando';
            let valor = '—';
            if (st === 'desabilitado')
                valor = 'off';
            else if (u && st === 'ok')
                valor = g.digital ? (u.valor ? '1' : '0') : `${formatar(u.valor, { ...g, casas: 0 })}${g.unidade === '°C' ? '°' : ''}`;
            $l.append(`<li><button type="button" data-sensor="${s.id}" class="${st === 'desabilitado' ? 'desab' : ''}"
                title="${s.id.toUpperCase()} — ${g.nome}">
                <span><span class="id-sensor">${s.id.toUpperCase()}</span>${g.nome}</span><span class="valor-lateral">${valor}</span></button></li>`);
        }
    },
    // ---------------------------------------------------------
    // Página de séries históricas
    // ---------------------------------------------------------
    prepararHistorico() {
        const opcoes = SENSORES.map(s => `<option value="${s.id}">${s.id.toUpperCase()}</option>`).join('');
        $('#hist-s1').html(opcoes).val('a1');
        $('#hist-s2').html('<option value="">Nenhuma</option>' + opcoes).val('a2');
        $('#hist-pontos').val('60');
        $('#hist-s1, #hist-s2, #hist-pontos').on('change', () => this.renderizarHistorico());
        $('#btn-csv').on('click', () => this.exportarCsv());
    },
    renderizarHistorico() {
        var _a, _b, _c, _d;
        // atualiza o rótulo das opções com a grandeza atual
        $('#hist-s1 option, #hist-s2 option').each((_, el) => {
            const v = $(el).val();
            if (v)
                $(el).text(`${v.toUpperCase()} — ${Estado.grandezaDe(v).nome}`);
        });
        let s1 = $('#hist-s1').val();
        if (!s1) {
            s1 = 'a1';
            $('#hist-s1').val(s1);
        }
        const s2 = (_a = $('#hist-s2').val()) !== null && _a !== void 0 ? _a : '';
        const n = parseInt($('#hist-pontos').val(), 10);
        const g1 = Estado.grandezaDe(s1);
        const h1 = (_b = Estado.historico[s1]) !== null && _b !== void 0 ? _b : [];
        let legenda = `<span class="legenda"><i class="leg-barra"></i>${g1.nome} (${s1.toUpperCase()}, ${g1.unidade || 'índice'})</span>`;
        let svg;
        if (s2 && s2 !== s1) {
            const g2 = Estado.grandezaDe(s2);
            legenda += `<span class="legenda"><i class="leg-linha"></i>${g2.nome} (${s2.toUpperCase()}, ${g2.unidade || 'índice'})</span>`;
            svg = Graficos.serie(h1, g1, (_c = Estado.historico[s2]) !== null && _c !== void 0 ? _c : [], g2, n);
        }
        else {
            svg = Graficos.serie(h1, g1, undefined, undefined, n);
        }
        $('#hist-legenda').html(legenda);
        $('#hist-grafico').html(svg);
        // tabela com as últimas leituras
        const $tb = $('#tabela-historico tbody').empty();
        const ult = h1.slice(-15).reverse();
        if (ult.length === 0)
            $tb.append('<tr><td colspan="4" class="texto-suave">Sem leituras ainda.</td></tr>');
        for (const l of ult) {
            $tb.append(`<tr><td>${horaCurta(l.t)}</td><td>${s1.toUpperCase()}</td><td>v${l.bruto}</td><td>${formatar(l.valor, g1)} ${g1.unidade}</td></tr>`);
        }
        const e = Blocos.estatisticas(s1);
        // sensores digitais (0/1): a média é a fração do tempo em estado 1
        const media = g1.digital && e
            ? `${formatar(e.media * 100, { ...g1, casas: 0 })}% das leituras em “${((_d = g1.rotulos) !== null && _d !== void 0 ? _d : ['0', '1'])[1]}”`
            : e ? `${formatar(e.media, g1)} ${g1.unidade}` : '';
        $('#hist-resumo').html(e
            ? `<div class="kv"><span>Leituras</span><strong>${h1.length}</strong></div>
               <div class="kv"><span>Mínima</span><strong>${formatar(e.min, g1)} ${g1.unidade}</strong></div>
               <div class="kv"><span>Máxima</span><strong>${formatar(e.max, g1)} ${g1.unidade}</strong></div>
               <div class="kv"><span>Média</span><strong>${media}</strong></div>`
            : '<div class="texto-suave">Sem leituras ainda.</div>');
    },
    exportarCsv() {
        var _a;
        const linhas = ['sensor;grandeza;hora;valor_bruto;valor;unidade'];
        for (const s of SENSORES) {
            const g = Estado.grandezaDe(s.id);
            for (const l of (_a = Estado.historico[s.id]) !== null && _a !== void 0 ? _a : []) {
                linhas.push([s.id, g.nome, new Date(l.t).toISOString(), l.bruto, l.valor.toFixed(2).replace('.', ','), g.unidade].join(';'));
            }
        }
        const blob = new Blob(['﻿' + linhas.join('\n')], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'leituras-estacao.csv';
        a.click();
        URL.revokeObjectURL(a.href);
    },
    // ---------------------------------------------------------
    toast(msg) {
        const $t = $(`<div class="toast align-items-center border-0" role="status" aria-live="polite">
            <div class="d-flex"><div class="toast-body">${escaparHtml(msg)}</div>
            <button type="button" class="btn-close me-2 m-auto" data-bs-dismiss="toast" aria-label="Fechar"></button></div></div>`);
        $('#area-toast').append($t);
        const t = bootstrap.Toast.getOrCreateInstance($t[0], { delay: 3000 });
        $t.on('hidden.bs.toast', () => $t.remove());
        t.show();
    },
};
$(() => App.iniciar());
