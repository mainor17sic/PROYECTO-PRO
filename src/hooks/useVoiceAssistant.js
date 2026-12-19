import { useEffect, useRef, useState, useCallback } from 'react';

// ============================================================
// CONFIGURACIÓN
// ============================================================
const ALIAS_PRODUCTOS = [
    { claves: ["pirujito", "pirujitos"], menu: "Pirujitos 🥖" },
    { claves: ["pirujo", "pirujos", "pirujo grande", "pirujos grandes", "pirujos grande"], menu: "Pirujos Grande 🥖" },
    { claves: ["pastelito", "pastelitos"], menu: "Pastelitos 🥯" },
    { claves: ["dulce", "dulces"], menu: "Dulce 🥐" },
    { claves: ["torta", "tortas"], menu: "Torta 🍪" },
    { claves: ["lagarto", "lagartos"], menu: "Lagarto 🐊" }
];

const TIMEOUT_HABLANDO_MS = 4000;
const TIMEOUT_NOTA_MS = 8000;
const RETARDO_SPEAK_MS = 150;
const GRACIA_POST_HABLA_MS = 400;

// ============================================================
// UTILIDADES
// ============================================================
const normalizar = (s) =>
    s.toLowerCase()
     .normalize("NFD")
     .replace(/[\u0300-\u036f]/g, "")
     .replace(/[¿?¡!.,]/g, "")
     .trim();

const PALABRAS_NUMERO = {
    "un": 1, "uno": 1, "una": 1,
    "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5,
    "seis": 6, "siete": 7, "ocho": 8, "nueve": 9, "diez": 10,
    "once": 11, "doce": 12, "trece": 13, "catorce": 14, "quince": 15,
    "dieciseis": 16, "diecisiete": 17, "dieciocho": 18, "diecinueve": 19,
    "veinte": 20
};

const palabrasANumero = (token) => {
    if (!token) return NaN;
    const t = normalizar(token);
    if (/^\d+$/.test(t)) return parseInt(t, 10);
    if (PALABRAS_NUMERO[t] !== undefined) return PALABRAS_NUMERO[t];
    return NaN;
};

const extraerProductos = (frase) => {
    const norm = normalizar(frase);
    const candidatos = [];
    for (const alias of ALIAS_PRODUCTOS) {
        for (const clave of alias.claves) {
            const idx = norm.indexOf(clave);
            if (idx !== -1) {
                candidatos.push({ idx, menu: alias.menu, clave });
                break;
            }
        }
    }
    candidatos.sort((a, b) => a.idx - b.idx);

    const resultados = [];
    for (const c of candidatos) {
        const antes = norm.slice(0, c.idx).split(/\s+/).filter(Boolean);
        let cant = 1;
        for (let i = antes.length - 1; i >= 0; i--) {
            const n = palabrasANumero(antes[i]);
            if (!isNaN(n)) { cant = n; break; }
            if (["y", "e", "de", "con", "el", "la", "los", "las", "unos", "unas"].includes(antes[i])) continue;
        }
        resultados.push({ cant, menu: c.menu, clave: c.clave });
    }
    return resultados;
};

const esAfirmativo = (frase) => /^(si|sip|claro|correcto|afirmativo|yes|ok|okay|va|simon)$/.test(normalizar(frase));
const esNegativo = (frase) => /^(no|nop|nel|nunca|negativo)$/.test(normalizar(frase));
const esTerminarPedido = (frase) => /(listo|eso es todo|es todo|siguiente|ya esta|ya|terminado|terminamos|nada mas|no mas)/.test(normalizar(frase));
const esMas = (frase) => /(si|otro|mas|agrega|dame|quiero|tambien)/.test(normalizar(frase));
const limpiarNombre = (n) => n.replace(/[^\x00-\x7F]/g, '').trim();

// ============================================================
// HOOK
// ============================================================
export function useVoiceAssistant({ activo, onActivar, onDesactivar, orderForm }) {
    const [estado, setEstado] = useState('IDLE');
    const [modoVoz, setModoVoz] = useState(false);
    const [voces, setVoces] = useState([]);
    const [vozSeleccionada, setVozSeleccionada] = useState('default');
    const [soportado, setSoportado] = useState(false);

    const recognitionRef = useRef(null);
    const hablandoRef = useRef(false);
    const timeoutHablandoRef = useRef(null);
    const timeoutNotaRef = useRef(null);
    const timeoutSpeakRef = useRef(null);
    const estadoRef = useRef('IDLE');
    const modoVozRef = useRef(false);
    const orderFormRef = useRef(orderForm);
    const vozSeleccionadaRef = useRef('default');
    const vocesRef = useRef([]);
    const activoRef = useRef(activo);
    const ultimoFinHablaRef = useRef(0);
    const manejarFraseRef = useRef(null);
    const pasosRef = useRef({});
    const iniciadoRef = useRef(false);

    useEffect(() => { estadoRef.current = estado; }, [estado]);
    useEffect(() => { modoVozRef.current = modoVoz; }, [modoVoz]);
    useEffect(() => { orderFormRef.current = orderForm; }, [orderForm]);
    useEffect(() => { vozSeleccionadaRef.current = vozSeleccionada; }, [vozSeleccionada]);
    useEffect(() => { vocesRef.current = voces; }, [voces]);
    useEffect(() => { activoRef.current = activo; }, [activo]);

    // ----------------------------------------------------------
    // ARRANQUE SEGURO DEL RECONOCIMIENTO
    // ----------------------------------------------------------
    const iniciarEscuchaSegura = useCallback((delay = 0) => {
        const ejecutar = () => {
            if (!modoVozRef.current || hablandoRef.current) return;
            const rec = recognitionRef.current;
            if (!rec) return;
            if (iniciadoRef.current) return;
            try {
                rec.start();
                iniciadoRef.current = true;
                console.log('[VOZ] start() OK');
            } catch (err) {
                // InvalidStateError suele significar que ya está corriendo
                if (err && err.name === 'InvalidStateError') {
                    iniciadoRef.current = true;
                    console.log('[VOZ] ya estaba iniciado');
                } else {
                    console.warn('[VOZ] start() falló:', err);
                }
            }
        };
        if (delay > 0) setTimeout(ejecutar, delay);
        else ejecutar();
    }, []);

    // ----------------------------------------------------------
    // INICIALIZACIÓN DEL RECONOCIMIENTO Y VOCES
    // ----------------------------------------------------------
    useEffect(() => {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        setSoportado(!!SR && !!window.speechSynthesis);

        if (SR) {
            const rec = new SR();
            rec.lang = 'es-GT';
            rec.continuous = false;
            rec.interimResults = false;
            rec.maxAlternatives = 1;

            rec.onstart = () => {
                iniciadoRef.current = true;
                console.log('[VOZ] onstart');
            };

            rec.onresult = (e) => {
                console.log('[VOZ] onresult');
                if (hablandoRef.current) return;
                if (Date.now() - ultimoFinHablaRef.current < GRACIA_POST_HABLA_MS) return;
                const ultimo = e.results[e.results.length - 1];
                const frase = (ultimo[0].transcript || '').trim();
                console.log('[VOZ] frase:', frase);
                if (frase && manejarFraseRef.current) manejarFraseRef.current(frase);
            };

            rec.onerror = (e) => {
                console.warn('[VOZ] error:', e.error);
                iniciadoRef.current = false;

                if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
                    setModoVoz(false);
                    modoVozRef.current = false;
                    onDesactivar?.();
                    return;
                }
                if (e.error === 'language-not-supported') {
                    rec.lang = 'es-MX';
                    iniciarEscuchaSegura(300);
                    return;
                }
                // Errores transitorios (no-speech, aborted, network): reintentar
                if (modoVozRef.current && !hablandoRef.current) {
                    iniciarEscuchaSegura(300);
                }
            };

            rec.onend = () => {
                iniciadoRef.current = false;
                console.log('[VOZ] onend');
                if (modoVozRef.current && !hablandoRef.current) {
                    iniciarEscuchaSegura(150);
                }
            };

            recognitionRef.current = rec;
        }

        const cargarVoces = () => {
            const todas = window.speechSynthesis?.getVoices() || [];
            const es = todas.filter(v => v.lang.toLowerCase().startsWith('es'));
            setVoces(es.length ? es : todas);
        };

        if (window.speechSynthesis) {
            cargarVoces();
            window.speechSynthesis.onvoiceschanged = cargarVoces;
        }

        const guardada = localStorage.getItem('vozSeleccionadaPRO');
        if (guardada) setVozSeleccionada(guardada);

        return () => {
            if (recognitionRef.current) {
                try {
                    recognitionRef.current.onend = null;
                    recognitionRef.current.onerror = null;
                    recognitionRef.current.onresult = null;
                    recognitionRef.current.abort();
                } catch (_) {}
            }
            if (timeoutHablandoRef.current) clearTimeout(timeoutHablandoRef.current);
            if (timeoutNotaRef.current) clearTimeout(timeoutNotaRef.current);
            if (timeoutSpeakRef.current) clearTimeout(timeoutSpeakRef.current);
        };
    }, [iniciarEscuchaSegura, onDesactivar]);

    // ----------------------------------------------------------
    // HABLAR (anti-eco)
    // ----------------------------------------------------------
    const hablar = useCallback((mensaje, opciones = {}) => {
        if (!window.speechSynthesis) return;
        if (!modoVozRef.current && !opciones.forzar) return;
        if (hablandoRef.current) return;

        hablandoRef.current = true;

        // Solo abortamos si ya había un reconocimiento activo
        if (recognitionRef.current && modoVozRef.current) {
            try { recognitionRef.current.abort(); } catch (_) {}
            iniciadoRef.current = false;
        }

        const utter = new SpeechSynthesisUtterance(mensaje);
        utter.lang = 'es-GT';
        utter.rate = 1.15;
        utter.pitch = 1;

        const sel = vozSeleccionadaRef.current;
        const lista = vocesRef.current;
        if (sel !== 'default' && lista[parseInt(sel, 10)]) {
            utter.voice = lista[parseInt(sel, 10)];
        } else {
            const vocesAll = lista.length ? lista : (window.speechSynthesis.getVoices() || []);
            const gt = vocesAll.find(v => v.lang.toLowerCase().startsWith('es-gt'));
            const mx = vocesAll.find(v => v.lang.toLowerCase().startsWith('es-mx'));
            const es = vocesAll.find(v => v.lang.toLowerCase().startsWith('es'));
            if (gt || mx || es) utter.voice = gt || mx || es;
        }

        let finalizado = false;
        const finalizar = () => {
            if (finalizado) return;
            finalizado = true;
            ultimoFinHablaRef.current = Date.now();
            if (timeoutHablandoRef.current) {
                clearTimeout(timeoutHablandoRef.current);
                timeoutHablandoRef.current = null;
            }
            hablandoRef.current = false;
            // Reanudar escucha solo si seguimos en modo voz
            if (modoVozRef.current) {
                iniciarEscuchaSegura(200);
            }
            opciones.onEnd?.();
        };

        utter.onend = finalizar;
        utter.onerror = finalizar;
        timeoutHablandoRef.current = setTimeout(finalizar, TIMEOUT_HABLANDO_MS);

        timeoutSpeakRef.current = setTimeout(() => {
            try {
                window.speechSynthesis.cancel();
                window.speechSynthesis.speak(utter);
            } catch (_) {
                finalizar();
            }
        }, RETARDO_SPEAK_MS);
    }, [iniciarEscuchaSegura]);

    const setEstadoSeguro = (nuevo) => {
        estadoRef.current = nuevo;
        setEstado(nuevo);
    };

    const apagar = useCallback(() => {
        setModoVoz(false);
        modoVozRef.current = false;
        setEstadoSeguro('IDLE');
        iniciadoRef.current = false;
        if (timeoutHablandoRef.current) { clearTimeout(timeoutHablandoRef.current); timeoutHablandoRef.current = null; }
        if (timeoutNotaRef.current) { clearTimeout(timeoutNotaRef.current); timeoutNotaRef.current = null; }
        if (timeoutSpeakRef.current) { clearTimeout(timeoutSpeakRef.current); timeoutSpeakRef.current = null; }
        hablandoRef.current = false;
        if (recognitionRef.current) {
            try { recognitionRef.current.abort(); } catch (_) {}
        }
        if (window.speechSynthesis) window.speechSynthesis.cancel();
        onDesactivar?.();
    }, [onDesactivar]);

    // ----------------------------------------------------------
    // PASOS DEL FLUJO
    // ----------------------------------------------------------
    pasosRef.current.pedirCliente = () => {
        setEstadoSeguro('PEDIR_CLIENTE');
        hablar('¿A nombre de quién es el pedido?');
    };

    pasosRef.current.pedirProductos = () => {
        setEstadoSeguro('PEDIR_PRODUCTOS');
        hablar('Escucho su pedido. Cuando quiera, diga listo para continuar.');
    };

    pasosRef.current.preguntarMas = () => {
        setEstadoSeguro('PREGUNTAR_MAS');
        hablar('¿Algo más?');
    };

    pasosRef.current.preguntarAnticipo = () => {
        setEstadoSeguro('PREGUNTAR_ANTICIPO');
        hablar('¿Hay anticipo?');
    };

    pasosRef.current.preguntarMontoAnticipo = () => {
        setEstadoSeguro('PREGUNTAR_MONTO_ANTICIPO');
        hablar('¿Cuánto es el anticipo?');
    };

    pasosRef.current.preguntarPagado = () => {
        setEstadoSeguro('PREGUNTAR_PAGADO');
        hablar('¿Ya está pagado?');
    };

    pasosRef.current.preguntarNota = () => {
        setEstadoSeguro('PREGUNTAR_NOTA');
        hablar('¿Alguna nota?');
    };

    pasosRef.current.dictarNota = () => {
        setEstadoSeguro('DICTAR_NOTA');
        hablar('Escucho la nota.');
        if (timeoutNotaRef.current) clearTimeout(timeoutNotaRef.current);
        timeoutNotaRef.current = setTimeout(() => {
            if (estadoRef.current === 'DICTAR_NOTA') {
                orderFormRef.current.setNota('');
                hablar('No escuché la nota. Sin nota.');
                pasosRef.current.resumenFinal();
            }
        }, TIMEOUT_NOTA_MS);
    };

    pasosRef.current.resumenFinal = () => {
        setEstadoSeguro('RESUMEN_FINAL');
        if (timeoutNotaRef.current) { clearTimeout(timeoutNotaRef.current); timeoutNotaRef.current = null; }
        const of = orderFormRef.current;
        const items = of.itemsForm.filter(it => it.cantidad > 0);
        const productosTxt = items.map(it => `${it.cantidad} ${limpiarNombre(it.nombre)}`).join(', ');
        const metodoTxt =
            of.metodoPago === 'pagado' ? 'pagado' :
            of.metodoPago === 'anticipo' ? `anticipo de ${of.montoAnticipo} quetzales` :
            'deuda';
        hablar(
            `Resumen del pedido. Cliente: ${of.cliente}. Productos: ${productosTxt}. ` +
            `Total: ${of.totalCuenta} quetzales. Método: ${metodoTxt}. ` +
            `Diga generar orden para confirmar.`
        );
    };

    pasosRef.current.generarOrden = async () => {
        setEstadoSeguro('GENERAR_ORDEN');
        const of = orderFormRef.current;
        const items = of.itemsForm.filter(it => it.cantidad > 0);
        if (!of.cliente) {
            hablar('Falta el nombre del cliente.');
            return pasosRef.current.pedirCliente();
        }
        if (items.length === 0) {
            hablar('No hay productos en el pedido.');
            return pasosRef.current.pedirProductos();
        }
        try {
            await of.crearPedido();
            hablar('Pedido creado.');
            setTimeout(() => apagar(), 800);
        } catch (err) {
            if (err.message === 'FALTA_ANTICIPO') {
                hablar('Falta el monto del anticipo.');
                return pasosRef.current.preguntarMontoAnticipo();
            }
            hablar('No se pudo crear el pedido.');
            console.error(err);
        }
    };

    const extraerMonto = (frase) => {
        const norm = normalizar(frase);
        const num = norm.match(/\d+(?:\.\d+)?/);
        if (num) return parseFloat(num[0]);
        const tokens = norm.split(/\s+/);
        for (const t of tokens) {
            const n = palabrasANumero(t);
            if (!isNaN(n)) return n;
        }
        return NaN;
    };

    // ----------------------------------------------------------
    // MANEJO DE FRASES POR ESTADO
    // ----------------------------------------------------------
    const manejarFrase = async (fraseOriginal) => {
        const frase = normalizar(fraseOriginal);
        const of = orderFormRef.current;
        const est = estadoRef.current;

        if (/(cancelar|detener|apagar|desactivar)/.test(frase) && est !== 'DICTAR_NOTA') {
            hablar('Asistente desactivado.');
            return apagar();
        }

        if (est === 'RESUMEN_FINAL') {
            if (/generar orden|generar la orden|confirmar|crear pedido/.test(frase)) return pasosRef.current.generarOrden();
            if (/resumen/.test(frase)) return pasosRef.current.resumenFinal();
            hablar('Diga generar orden para confirmar, o resumen para escucharlo de nuevo.');
            return;
        }

        if (est === 'PEDIR_CLIENTE') {
            if (frase.length > 0) {
                of.setCliente(fraseOriginal.trim());
                hablar(`Perfecto, ${fraseOriginal.trim()}.`);
                return pasosRef.current.pedirProductos();
            }
            hablar('No escuché el nombre. ¿A nombre de quién es el pedido?');
            return;
        }

        if (est === 'PEDIR_PRODUCTOS') {
            if (esTerminarPedido(frase)) {
                if (of.itemsForm.every(it => it.cantidad === 0)) {
                    hablar('Aún no hay productos. Diga los productos del pedido.');
                    return;
                }
                return pasosRef.current.preguntarAnticipo();
            }
            const encontrados = extraerProductos(fraseOriginal);
            if (encontrados.length === 0) {
                hablar('No tengo eso en el menú. Los productos son pirujitos, pirujos grande, pastelitos, dulce, torta y lagarto.');
                return;
            }
            const nuevos = of.itemsForm.map(it => {
                const match = encontrados.find(e => e.menu === it.nombre);
                if (match) return { ...it, cantidad: (it.cantidad || 0) + match.cant };
                return it;
            });
            of.setItemsForm(nuevos);
            const confirmacion = encontrados.map(e => `${e.cant} ${limpiarNombre(e.menu)}`).join(' y ');
            hablar(`Agregado: ${confirmacion}.`);
            return pasosRef.current.preguntarMas();
        }

        if (est === 'PREGUNTAR_MAS') {
            if (esTerminarPedido(frase) || esNegativo(frase)) return pasosRef.current.preguntarAnticipo();
            if (esAfirmativo(frase) || esMas(frase)) return pasosRef.current.pedirProductos();
            const encontrados = extraerProductos(fraseOriginal);
            if (encontrados.length > 0) {
                const nuevos = of.itemsForm.map(it => {
                    const match = encontrados.find(e => e.menu === it.nombre);
                    if (match) return { ...it, cantidad: (it.cantidad || 0) + match.cant };
                    return it;
                });
                of.setItemsForm(nuevos);
                const confirmacion = encontrados.map(e => `${e.cant} ${limpiarNombre(e.menu)}`).join(' y ');
                hablar(`Agregado: ${confirmacion}.`);
                return pasosRef.current.preguntarMas();
            }
            hablar('¿Algo más?');
            return;
        }

        if (est === 'PREGUNTAR_ANTICIPO') {
            if (esAfirmativo(frase)) return pasosRef.current.preguntarMontoAnticipo();
            if (esNegativo(frase)) return pasosRef.current.preguntarPagado();
            hablar('¿Hay anticipo? Responda sí o no.');
            return;
        }

        if (est === 'PREGUNTAR_MONTO_ANTICIPO') {
            const monto = extraerMonto(fraseOriginal);
            if (isNaN(monto) || monto <= 0) {
                hablar('No entendí el monto. Diga solo el número.');
                return;
            }
            of.setMontoAnticipo(String(monto));
            of.setMetodoPago('anticipo');
            hablar(`Anticipo de ${monto} quetzales registrado.`);
            return pasosRef.current.preguntarPagado();
        }

        if (est === 'PREGUNTAR_PAGADO') {
            if (esAfirmativo(frase)) {
                of.setMetodoPago('pagado');
                hablar('Marcado como pagado.');
                return pasosRef.current.preguntarNota();
            }
            if (esNegativo(frase)) {
                if (of.metodoPago !== 'anticipo') of.setMetodoPago('pendiente');
                hablar('Entendido.');
                return pasosRef.current.preguntarNota();
            }
            hablar('¿Ya está pagado? Responda sí o no.');
            return;
        }

        if (est === 'PREGUNTAR_NOTA') {
            if (esAfirmativo(frase)) return pasosRef.current.dictarNota();
            if (esNegativo(frase)) {
                of.setNota('');
                return pasosRef.current.resumenFinal();
            }
            hablar('¿Alguna nota? Responda sí o no.');
            return;
        }

        if (est === 'DICTAR_NOTA') {
            if (timeoutNotaRef.current) { clearTimeout(timeoutNotaRef.current); timeoutNotaRef.current = null; }
            if (esNegativo(frase) || /sin nota|ninguna/.test(frase)) {
                of.setNota('');
                hablar('Sin nota.');
                return pasosRef.current.resumenFinal();
            }
            of.setNota(fraseOriginal.trim());
            hablar('Nota registrada.');
            return pasosRef.current.resumenFinal();
        }
    };

    manejarFraseRef.current = manejarFrase;

    // ----------------------------------------------------------
    // ACTIVAR / APAGAR
    // ----------------------------------------------------------
    const activar = useCallback(() => {
        if (!soportado) {
            console.warn('[VOZ] no soportado');
            return;
        }
        if (modoVozRef.current) return;
        setModoVoz(true);
        modoVozRef.current = true;
        setEstadoSeguro('PEDIR_CLIENTE');

        // Saludo forzado; al terminar, recién arrancamos el micrófono.
        hablar('Hola. Soy tu asistente de pedidos.', {
            forzar: true,
            onEnd: () => {
                iniciarEscuchaSegura(200);
                setTimeout(() => pasosRef.current.pedirCliente(), 100);
            }
        });
        onActivar?.();
    }, [soportado, hablar, iniciarEscuchaSegura, onActivar]);

    const toggle = useCallback(() => {
        if (modoVozRef.current) apagar();
        else activar();
    }, [activar, apagar]);

    const cambiarVoz = (valor) => {
        setVozSeleccionada(valor);
        localStorage.setItem('vozSeleccionadaPRO', valor);
    };

    useEffect(() => {
        if (!activo && modoVozRef.current) apagar();
    }, [activo, apagar]);

    return {
        modoVoz,
        estado,
        soportado,
        voces,
        vozSeleccionada,
        cambiarVoz,
        toggle,
        activar,
        apagar
    };
}