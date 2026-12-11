"use strict";
// =============================================================
// Área administrativa: sensores, rede/relógio, conta, log
// =============================================================
const Admin = {
    iniciar() {
        $('#form-sensores').on('submit', (ev) => { ev.preventDefault(); this.enviarSensores(); });
        $('#form-rede').on('submit', (ev) => { ev.preventDefault(); this.enviarRede(); });
        $('#form-senha').on('submit', (ev) => { ev.preventDefault(); this.trocarSenha(); });
        $('#form-estacao').on('submit', (ev) => { ev.preventDefault(); this.salvarEstacao(); });
        $('#btn-restaurar-layout').on('click', () => {
            Estado.restaurarLayout();
            Blocos.renderizar();
            App.toast('Painel restaurado para o layout padrão.');
        });
        $('#btn-limpar-log').on('click', () => { Log.itens = []; this.renderizarLog(); });
        // ao escolher uma grandeza que tem tipo correspondente na estação, sugere o tipo
        $('#tabela-sensores').on('change', '.sel-grandeza', (ev) => {
            const g = GRANDEZAS[$(ev.currentTarget).val()];
            if (g.tipoEstacao)
                $(ev.currentTarget).closest('tr').find('.sel-tipo').val(String(g.tipoEstacao));
        });
        Log.aoMudar = () => { if ($('#pagina-admin').is(':visible'))
            this.renderizarLog(); };
    },
    /** Preenche os formulários com o espelho atual da configuração. */
    renderizar() {
        this.renderizarSensores();
        const c = Estado.config;
        $('#cfg-addr').val(c.addr);
        $('#cfg-ntpserver').val(c.ntpserver);
        $('#cfg-ntptime').val(c.ntptime);
        $('#cfg-ntpenable').prop('checked', c.ntpenable === '1');
        const p = Estado.prefs;
        $('#pref-nome').val(p.nomeEstacao);
        $('#pref-lat').val(String(p.latitude));
        $('#pref-lng').val(String(p.longitude));
        $('#pref-intervalo').val(String(p.intervalo));
        $('#conta-usuario').text(Estado.usuario);
        this.renderizarLog();
    },
    renderizarSensores() {
        const $tb = $('#tabela-sensores tbody').empty();
        for (const s of SENSORES) {
            const pref = s.digital ? 'd' : 'a';
            const chaveEnable = s.digital ? `${s.id}enable` : `${s.id}Enable`;
            const tipos = s.digital ? TIPOS_DIGITAIS : TIPOS_ANALOGICOS;
            const optTipos = Object.entries(tipos).map(([k, v]) => `<option value="${k}" ${Estado.config[`${s.id}type`] === k ? 'selected' : ''}>${k} — ${v}</option>`).join('');
            const optGrand = Object.values(GRANDEZAS)
                .filter(g => !!g.digital === s.digital)
                .map(g => `<option value="${g.id}" ${Estado.mapeamento[s.id] === g.id ? 'selected' : ''}>${g.nome}</option>`).join('');
            $tb.append(`
              <tr data-sensor="${s.id}">
                <td><strong>${s.id.toUpperCase()}</strong><div class="texto-mini">${pref === 'a' ? 'Analógico' : 'Digital'} · GPIO ${s.gpio}</div></td>
                <td><div class="form-check form-switch m-0">
                      <input class="form-check-input chk-enable" type="checkbox" role="switch" data-param="${chaveEnable}"
                        aria-label="Habilitar ${s.id}" ${Estado.config[chaveEnable] === '1' ? 'checked' : ''}></div></td>
                <td><select class="form-select form-select-sm sel-tipo" data-param="${s.id}type" aria-label="Tipo de ${s.id}">${optTipos}</select></td>
                <td><input class="form-control form-control-sm inp-freq" type="number" min="1" step="1" data-param="${s.id}freq"
                      aria-label="Frequência de ${s.id}" value="${Estado.config[`${s.id}freq`]}"></td>
                <td><select class="form-select form-select-sm sel-grandeza" aria-label="Grandeza exibida de ${s.id}">${optGrand}</select></td>
              </tr>`);
        }
    },
    /** Envia uma lista de parâmetros, um comando set por vez. */
    async enviar(pares, $saida) {
        var _a;
        if (!Estado.api)
            return;
        if (pares.length === 0) {
            $saida.html('<div class="alert alert-secondary py-2 mb-0">Nenhuma alteração para enviar.</div>');
            return;
        }
        $saida.html('<div class="texto-suave">Enviando…</div>');
        const linhas = [];
        for (const [param, valor] of pares) {
            let r;
            try {
                r = await Estado.api.ajustar(param, valor);
            }
            catch (_b) {
                linhas.push(`<li class="erro"><code>set ${param}=${valor}</code> — sem resposta da estação</li>`);
                continue;
            }
            if (r === '-3') {
                App.sessaoExpirada();
                return;
            }
            if (r === '1')
                Estado.config[param] = valor;
            linhas.push(`<li class="${r === '1' ? 'ok' : 'erro'}"><code>set ${param}=${valor}</code> → <strong>${escaparHtml(r)}</strong> ${(_a = CODIGOS[r]) !== null && _a !== void 0 ? _a : ''}</li>`);
        }
        Estado.salvarConfig();
        $saida.html(`<ul class="lista-resultado">${linhas.join('')}</ul>`);
        Blocos.atualizar();
    },
    enviarSensores() {
        const pares = [];
        let erro = '';
        let mudouGrandeza = false;
        $('#tabela-sensores tbody tr').each((_, tr) => {
            const $tr = $(tr);
            const sensor = $tr.data('sensor');
            const en = $tr.find('.chk-enable');
            const valEn = en.is(':checked') ? '1' : '0';
            if (Estado.config[en.data('param')] !== valEn)
                pares.push([en.data('param'), valEn]);
            const tp = $tr.find('.sel-tipo');
            if (Estado.config[tp.data('param')] !== tp.val())
                pares.push([tp.data('param'), tp.val()]);
            const fq = $tr.find('.inp-freq');
            const vf = String(fq.val()).trim();
            if (!/^\d+$/.test(vf) || parseInt(vf, 10) < 1)
                erro = `Frequência inválida em ${sensor.toUpperCase()}.`;
            else if (Estado.config[fq.data('param')] !== vf)
                pares.push([fq.data('param'), vf]);
            // grandeza exibida: configuração apenas do painel
            const g = $tr.find('.sel-grandeza').val();
            if (Estado.mapeamento[sensor] !== g) {
                Estado.mapeamento[sensor] = g;
                Estado.reconverter(sensor);
                mudouGrandeza = true;
            }
        });
        Estado.salvarMapeamento();
        if (mudouGrandeza) {
            Blocos.atualizar();
            App.atualizarLateral();
        }
        if (erro) {
            $('#resultado-sensores').html(`<div class="alert alert-warning py-2 mb-0">${erro}</div>`);
            return;
        }
        if (pares.length === 0 && mudouGrandeza) {
            $('#resultado-sensores').html(`<div class="alert alert-success py-2 mb-0">Grandeza exibida atualizada no painel.
                Nenhum comando precisou ser enviado à estação.</div>`);
            return;
        }
        this.enviar(pares, $('#resultado-sensores'));
    },
    enviarRede() {
        const addr = String($('#cfg-addr').val()).trim();
        const srv = String($('#cfg-ntpserver').val()).trim();
        const tempo = String($('#cfg-ntptime').val()).trim();
        const ntp = $('#cfg-ntpenable').is(':checked') ? '1' : '0';
        const hex = /^0x[0-9A-Fa-f]{2}$/;
        const problemas = [];
        if (!hex.test(addr))
            problemas.push('Endereço LoRa deve ser hexadecimal de 8 bits, ex.: 0x1A.');
        if (!hex.test(srv))
            problemas.push('Servidor NTP deve ser hexadecimal de 8 bits, ex.: 0x10.');
        if (!/^\d+$/.test(tempo))
            problemas.push('Intervalo NTP deve ser um número inteiro de minutos.');
        if (problemas.length) {
            $('#resultado-rede').html(`<div class="alert alert-warning py-2 mb-0">${problemas.join('<br>')}</div>`);
            return;
        }
        const pares = [];
        const novos = { addr, ntpserver: srv, ntptime: tempo, ntpenable: ntp };
        for (const [k, v] of Object.entries(novos))
            if (Estado.config[k] !== v)
                pares.push([k, v]);
        this.enviar(pares, $('#resultado-rede'));
    },
    /**
     * Confere a senha na estação com um aut avulso (sessão temporária, encerrada em seguida).
     * Usado quando a sessão foi restaurada após recarregar a página e a senha digitada no login não está mais na memória.
     */
    async conferirNoServidor(senha) {
        if (!Estado.api)
            return false;
        const temp = new EstacaoApi(Estado.api.url);
        const r = await temp.autenticar(Estado.usuario, senha);
        if (r !== '1')
            return false;
        try {
            await temp.sair();
        }
        catch (_a) { /* a sessão temporária expira sozinha */ }
        return true;
    },
    async trocarSenha() {
        const atual = String($('#senha-atual').val());
        const nova = String($('#senha-nova').val());
        const conf = String($('#senha-confirma').val());
        const $r = $('#resultado-senha');
        let confere;
        if (Estado.senhaDemo) {
            confere = atual === Estado.senhaDemo;
        }
        else {
            try {
                confere = await this.conferirNoServidor(atual);
            }
            catch (_a) {
                $r.html('<div class="alert alert-warning py-2 mb-0">Não foi possível conferir a senha: a estação não respondeu.</div>');
                return;
            }
            if (confere)
                Estado.senhaDemo = atual;
        }
        if (!confere) {
            $r.html('<div class="alert alert-danger py-2 mb-0">Senha atual incorreta.</div>');
            return;
        }
        if (nova.length < 6) {
            $r.html('<div class="alert alert-warning py-2 mb-0">A nova senha precisa ter pelo menos 6 caracteres.</div>');
            return;
        }
        if (nova.length > 8) {
            $r.html('<div class="alert alert-warning py-2 mb-0">O protocolo limita a senha a 8 caracteres.</div>');
            return;
        }
        if (nova !== conf) {
            $r.html('<div class="alert alert-warning py-2 mb-0">A confirmação não confere.</div>');
            return;
        }
        Estado.senhaDemo = nova;
        $('#form-senha')[0].reset();
        $r.html(`<div class="alert alert-info py-2 mb-0">Senha alterada nesta tela apenas como demonstração.
                 O protocolo da estação não tem comando de troca de senha e não há persistência:
                 o login continua com a senha configurada no servidor.</div>`);
    },
    salvarEstacao() {
        const lat = parseFloat(String($('#pref-lat').val()).replace(',', '.'));
        const lng = parseFloat(String($('#pref-lng').val()).replace(',', '.'));
        const intervalo = parseInt(String($('#pref-intervalo').val()), 10);
        const $r = $('#resultado-estacao');
        if (isNaN(lat) || lat < -90 || lat > 90 || isNaN(lng) || lng < -180 || lng > 180) {
            $r.html('<div class="alert alert-warning py-2 mb-0">Coordenadas inválidas.</div>');
            return;
        }
        if (isNaN(intervalo) || intervalo < 1) {
            $r.html('<div class="alert alert-warning py-2 mb-0">Intervalo deve ser de pelo menos 1 segundo.</div>');
            return;
        }
        Estado.prefs = { nomeEstacao: String($('#pref-nome').val()).trim() || 'Estação', latitude: lat, longitude: lng, intervalo };
        Estado.salvarPrefs();
        App.atualizarCabecalho();
        Blocos.renderizar();
        App.iniciarConsulta();
        $r.html('<div class="alert alert-success py-2 mb-0">Dados da estação salvos neste navegador.</div>');
    },
    renderizarLog() {
        var _a;
        const $tb = $('#tabela-log tbody').empty();
        if (Log.itens.length === 0) {
            $tb.append('<tr><td colspan="4" class="texto-suave">Nenhum comando registrado.</td></tr>');
            return;
        }
        for (const l of Log.itens) {
            $tb.append(`<tr class="${l.ok ? '' : 'linha-erro'}">
                <td>${horaCurta(l.hora)}</td><td><code>${escaparHtml(l.comando)}</code></td>
                <td><strong>${escaparHtml(l.resposta)}</strong></td><td>${(_a = CODIGOS[l.resposta]) !== null && _a !== void 0 ? _a : (l.resposta.startsWith('v') ? 'Leitura' : '')}</td></tr>`);
        }
    },
};
