// =============================================================
// Tipos e constantes do protocolo da estação meteorológica
// =============================================================

/** Grandezas físicas que o painel sabe exibir. */
type GrandezaId =
    | 'temperatura' | 'umidade' | 'pressao' | 'luminosidade' | 'uv'
    | 'vento_vel' | 'vento_dir' | 'chuva' | 'estado';

interface Grandeza {
    id: GrandezaId;
    nome: string;
    unidade: string;
    min: number;           // valor físico correspondente à leitura 0
    max: number;           // valor físico correspondente à leitura máxima (4095)
    casas: number;         // casas decimais na exibição
    digital?: boolean;     // grandezas de sensores digitais (0/1)
    rotulos?: [string, string]; // texto para 0 e 1 (digitais)
    tipoEstacao?: number;  // valor de aXtype correspondente, quando existe
}

/** Leitura analógica do ESP32: ADC de 12 bits (0 a 4095). */
const ADC_MAX = 4095;

const GRANDEZAS: Record<GrandezaId, Grandeza> = {
    temperatura:  { id: 'temperatura',  nome: 'Temperatura',          unidade: '°C',   min: -10, max: 50,   casas: 1, tipoEstacao: 2 },
    umidade:      { id: 'umidade',      nome: 'Umidade relativa',     unidade: '%',    min: 0,   max: 100,  casas: 0, tipoEstacao: 1 },
    pressao:      { id: 'pressao',      nome: 'Pressão atmosférica',  unidade: 'hPa',  min: 950, max: 1050, casas: 0, tipoEstacao: 5 },
    luminosidade: { id: 'luminosidade', nome: 'Luminosidade',         unidade: '%',    min: 0,   max: 100,  casas: 0, tipoEstacao: 3 },
    uv:           { id: 'uv',           nome: 'Índice UV',            unidade: '',     min: 0,   max: 11,   casas: 1, tipoEstacao: 7 },
    vento_vel:    { id: 'vento_vel',    nome: 'Velocidade do vento',  unidade: 'km/h', min: 0,   max: 100,  casas: 0 },
    vento_dir:    { id: 'vento_dir',    nome: 'Direção do vento',     unidade: '°',    min: 0,   max: 359,  casas: 0 },
    chuva:        { id: 'chuva',        nome: 'Chuva',                unidade: '',     min: 0,   max: 1,    casas: 0, digital: true, rotulos: ['Sem chuva', 'Chovendo'] },
    estado:       { id: 'estado',       nome: 'Estado digital',       unidade: '',     min: 0,   max: 1,    casas: 0, digital: true, rotulos: ['Desligado', 'Ligado'] },
};

interface SensorInfo {
    id: string;       // a1..a10, d1, d2
    gpio: number;
    digital: boolean;
}

const SENSORES: SensorInfo[] = [
    { id: 'a1', gpio: 13, digital: false }, { id: 'a2', gpio: 12, digital: false },
    { id: 'a3', gpio: 14, digital: false }, { id: 'a4', gpio: 27, digital: false },
    { id: 'a5', gpio: 26, digital: false }, { id: 'a6', gpio: 25, digital: false },
    { id: 'a7', gpio: 33, digital: false }, { id: 'a8', gpio: 32, digital: false },
    { id: 'a9', gpio: 35, digital: false }, { id: 'a10', gpio: 34, digital: false },
    { id: 'd1', gpio: 16, digital: true },  { id: 'd2', gpio: 17, digital: true },
];

/** Tipos aceitos por aXtype (documento de projeto). */
const TIPOS_ANALOGICOS: Record<number, string> = {
    1: 'Sensor de umidade',
    2: 'Sensor analógico de temperatura',
    3: 'Sensor de intensidade luminosa (LDR)',
    4: 'Sensor digital de temperatura',
    5: 'Sensor digital de pressão',
    6: 'Sensor digital de umidade relativa',
    7: 'Sensor digital de radiação UV',
};

/** Tipos aceitos por dXtype. */
const TIPOS_DIGITAIS: Record<number, string> = {
    1: 'Temperatura e umidade',
    2: 'Pressão e temperatura',
};

/** Significado dos códigos de retorno do protocolo. */
const CODIGOS: Record<string, string> = {
    '1':  'Comando executado com sucesso',
    '-1': 'Erro na autenticação',
    '-2': 'Erro de sintaxe do comando',
    '-3': 'Dispositivo não autenticado',
    '-4': 'Id de sensor inexistente',
    '-5': 'Sensor informado não habilitado',
    '-6': 'Parâmetro inexistente',
    '-7': 'O valor do parâmetro é inválido',
};

type TipoBloco =
    | 'destaque' | 'texto' | 'gauge' | 'barra' | 'bussola'
    | 'digital' | 'serie' | 'sobreposta' | 'mapa' | 'estacao';

interface Bloco {
    id: string;
    tipo: TipoBloco;
    sensores: string[];
    largura: number; // colunas do grid Bootstrap (3, 4, 6, 8 ou 12)
}

interface Leitura {
    t: number;      // timestamp (ms)
    bruto: number;  // valor devolvido pela estação
    valor: number;  // valor convertido para a grandeza
}

type StatusSensor = 'aguardando' | 'ok' | 'desabilitado' | 'erro';

interface RegistroLog {
    hora: Date;
    comando: string;
    resposta: string;
    ok: boolean;
}

/** Bootstrap carregado via <script> (bundle). */
declare const bootstrap: any;
