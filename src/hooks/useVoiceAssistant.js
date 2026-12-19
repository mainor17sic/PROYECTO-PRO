import { useEffect, useRef, useState, useCallback } from 'react';

// ============================================================
// CONFIGURACIÓN
// ============================================================
const PRODUCTOS_MENU = [
    { nombre: "Pirujitos 🥖", precio: 1 },
    { nombre: "Pirujos Grande 🥖", precio: 1 },
    { nombre: "Pastelitos 🥯", precio: 2 },
    { nombre: "Dulce 🥐", precio: 1 },
    { nombre: "Torta 🍪", precio: 10 },
    { nombre: "Lagarto 🐊", precio: 15 }
];

// Mapeo de alias normalizados -> nombre exacto del menú
// Sin acentos, minúsculas, singular/plural manejado aparte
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

// Extrae pares (cantidad, producto) de una frase.
// Ej: "dos pirujitos y tres pastelitos" -> [{cant:2, menu:"Pirujitos 🥖"}, {cant:3, menu:"Pastelitos 🥯"}]
const extraerProductos = (frase) => {
    const norm = normalizar(frase);
    const resultados = [];

    // Buscamos cada alias en la frase
    const candidatos = [];
    for (const alias of ALIAS_PRODUCTOS) {
        for (const clave of alias.claves) {
            const idx = norm.indexOf(clave);
            if (idx !== -1) {
                candidatos.push({ idx, len: clave.length, menu: alias.menu, clave });
                break; // un alias por producto
            }
        }
    }

    // Ordenamos por posición en la frase
    candidatos.sort((a, b) => a.idx - b.idx);

    for (const c of candidatos) {
        // Buscamos el número más cercano ANTES del producto
        const antes = norm.slice(0, c.idx).split(/\s+/).filter(Boolean);
        let cant = 1;
        for (let i = antes.length - 1; i >= 0; i--) {
            const n = palabrasANumero(antes[i]);
            if (!isNaN(n)) { cant = n; break; }
            // si la palabra es "y" o similar, seguimos
            if (["y", "e", "de", "con", "el", "la", "los", "las", "unos", "unas"].includes(antes[i])) continue;
        }
        resultados.push({ cant, menu: c.menu, clave: c.clave });
    }

    return resultados;
};

const esAfirmativo = (frase) => {
    const n = normalizar(frase);
    return /^(si|sip|claro|correcto|afirmativo|yes|ok|okay|va|simon)$/.test(n);
};

const esNegativo = (frase) => {
    const n = normalizar(frase);
    return /^(no|nop|nel|nunca|negativo)$/.test(n);
};

const esTerminarPedido = (frase) => {
    const n = normalizar(frase);
    return /(listo|eso es todo|es todo|siguiente|ya esta|ya|terminado|terminamos|nada mas|no mas)/.test(n);
};

const esMas = (frase) => {
    const n = normalizar(frase);
    return /(si|otro|mas|agrega|dame|quiero|tambien)/.test(n);
};

// ============================================================
// HOOK
// ============================================================
export function useVoiceAssistant({
    activo,
    onActivar,
    onDesactivar,
    orderForm
}) {
    const [estado, setEstado] = useState('IDLE');
    const [modoVoz, setModoVoz] = useState(false);
    const [voces, setVoces] = useState([]);
    const [vozSeleccionada, setVozSeleccionada] = useState('default');
    const [soportado, setSoportado] = useState(false);

    const recognitionRef = useRef(null);
    const hablandoRef = useRef(false);
    const timeoutHablandoRef = useRef(null);
    const timeoutNotaRef = useRef(null);
    const estadoRef = useRef('IDLE');
    const modoVozRef = useRef(false);
    const orderFormRef = useRef(orderForm);
    const vozSeleccionadaRef = useRef('default');
    const vocesRef = useRef([]);

    // Mantener refs actualizadas
    useEffect(() => { estadoRef.current = estado; }, [estado]);
    useEffect(() => { modoVozRef.current = modoVoz; }, [modoVoz]);
    useEffect(() => { orderFormRef.current = orderForm; }, [orderForm]);
    useEffect(() => { vozSeleccionadaRef.current = vozSeleccionada; }, [vozSeleccionada]);
    useEffect(() => { vocesRef.current = voces; }, [voces]);

    // ----------------------------------------------------------
    // INICIALIZACIÓN DE RECONOCIMIENTO Y VOCES
    // ----------------------------------------------------------
    useEffect(() => {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        setSoportado(!!SR && !!window.speechSynthesis);

        if (SR) {
            const rec = new SR();
            rec.lang = 'es-GT';
            rec.continuous = true;
            rec.interimResults = false;
            rec.maxAlternatives = 1;

            rec.onresult = (e) => {
                if (hablandoRef.current) return;
                const ultimo = e.results[e.results.length - 1];
                const frase = (ultimo[0].transcript || '').trim();
                if (frase) manejarFrase(frase);
            };

            rec.onerror = (e) => {
                // no-speech, aborted, not-allowed, etc.
                if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
                    console.warn('Permiso de micrófono denegado');
                    setModoVoz(false);
                    onDesactivar?.();
                }
            };

            rec.onend = () => {
                if (modoVozRef.current && !hablandoRef.current) {
                    try { rec.start(); } catch (_) {}
                }
            };

            recognitionRef.current = rec;
        }

        // Voces
        const cargarVoces = () => {
            const todas = window.speechSynthesis?.getVoices() || [];
            const es = todas.filter(v => v.lang.toLowerCase().startsWith('es'));
            setVoces(es);
            // Fallback: si no hay es-*, usamos todas
            setVoces(es.length ? es : todas);
        };

        if (window.speechSynthesis) {
            cargarVoces();
            window.speechSynthesis.onvoiceschanged = cargarVoces;
        }

        // Persistencia de voz
        const guardada = localStorage.getItem('vozSeleccionadaPRO');
        if (guardada) setVozSeleccionada(guardada);

        return () => {
            if (recognitionRef.current) {
                try { recognitionRef.current.onend = null; recognitionRef.current.stop(); } catch (_) {}
            }
            if (timeoutHablandoRef.current) clearTimeout(timeoutHablandoRef.current);
            if (timeoutNotaRef.current) clearTimeout(timeoutNotaRef.current);
        };
    }, []);

    // ----------------------------------------------------------
    // HABLAR
    // ----------------------------------------------------------
    const hablar = useCallback((mensaje, opciones = {}) => {
        if (!window.speechSynthesis) return;

        // Si el asistente está apagado, no hablamos salvo que se fuerce
        if (!modoVozRef.current && !opciones.forzar) return;

        const yaHablando = hablandoRef.current;
        if (yaHablando) return;

        hablandoRef.current = true;

        // Pausar reconocimiento mientras hablamos
        if (recognitionRef.current) {
            try { recognitionRef.current.stop(); } catch (_) {}
        }

        const utter = new SpeechSynthesisUtterance(mensaje);
        utter.lang = 'es-GT';
        utter.rate = 1.15;
        utter.pitch = 1;

        // Voz seleccionada
        const sel = vozSeleccionadaRef.current;
        const lista = vocesRef.current;
        if (sel !== 'default' && lista[parseInt(sel, 10)]) {
            utter.voice = lista[parseInt(sel, 10)];
        } else {
            // Fallback
            const voces = lista.length ? lista : (window.speechSynthesis.getVoices() || []);
            const gt = voces.find(v => v.lang.toLowerCase().startsWith('es-gt'));
            const mx = voces.find(v => v.lang.toLowerCase().startsWith('es-mx'));
            const es = voces.find(v => v.lang.toLowerCase().startsWith('es'));
            if (gt || mx || es) utter.voice = gt || mx || es;
        }

        let finalizado = false;
        const finalizar = () => {
            if (finalizado) return;
            finalizado = true;
            if (timeoutHablandoRef.current) {
                clearTimeout(timeoutHablandoRef.current);
                timeoutHablandoRef.current = null;
            }
            hablandoRef.current = false;
            if (modoVozRef.current && recognitionRef.current) {
                try { recognitionRef.current.start(); } catch (_) {}
            }
            opciones.onEnd?.();
        };

        utter.onend = finalizar;
        utter.onerror = finalizar;

        // Timeout de seguridad
        timeoutHablandoRef.current = setTimeout(finalizar, TIMEOUT_HABLANDO_MS);

        try {
            window.speechSynthesis.cancel();
            window.speechSynthesis.speak(utter);
        } catch (_) {
            finalizar();
        }
    }, []);

    // ----------------------------------------------------------
    // MÁQUINA DE ESTADOS
    // ----------------------------------------------------------
    const setEstadoSeguro = (nuevo) => {
        estadoRef.current = nuevo;
        setEstado(nuevo);
    };

    const reiniciarEscucha = () => {
        if (!recognitionRef.current) return;
        try { recognitionRef.current.stop(); } catch (_) {}
        if (modoVozRef.current) {
            try { recognitionRef.current.start(); } catch (_) {}
        }
    };

    // --- Acciones de cada paso ---
    const pasos = useRef({});

    pasos.current.pedirCliente = () => {
        setEstadoSeguro('PEDIR_CLIENTE');
        hablar('¿A nombre de quién es el pedido?');
    };

    pasos.current.pedirProductos = () => {
        setEstadoSeguro('PEDIR_PRODUCTOS');
        hablar('Escucho su pedido. Cuando quiera, diga listo para continuar.');
    };

    pasos.current.preguntarMas = () => {
        setEstadoSeguro('PREGUNTAR_MAS');
        hablar('¿Algo más?');
    };

    pasos.current.preguntarAnticipo = () => {
        setEstadoSeguro('PREGUNTAR_ANTICIPO');
        hablar('¿Hay anticipo?');
    };

    pasos.current.preguntarMontoAnticipo = () => {
        setEstadoSeguro('PREGUNTAR_MONTO_ANTICIPO');
        hablar('¿Cuánto es el anticipo?');
    };

    pasos.current.preguntarPagado = () => {
        setEstadoSeguro('PREGUNTAR_PAGADO');
        hablar('¿Ya está pagado?');
    };

    pasos.current.preguntarNota = () => {
        setEstadoSeguro('PREGUNTAR_NOTA');
        hablar('¿Alguna nota?');
    };

    pasos.current.dictarNota = () => {
        setEstadoSeguro('DICTAR_NOTA');
        hablar('Escucho la nota.');

        // Configurar reconocimiento para nota: continuous=false
        if (recognitionRef.current) {
            recognitionRef.current.continuous = false;
        }

        // Timeout de seguridad para la nota
        if (timeoutNotaRef.current) clearTimeout(timeoutNotaRef.current);
        timeoutNotaRef.current = setTimeout(() => {
            if (estadoRef.current === 'DICTAR_NOTA') {
                orderFormRef.current.setNota('');
                hablar('No escuché la nota. Sin nota.');
                pasos.current.resumenFinal();
            }
        }, TIMEOUT_NOTA_MS);
    };

    pasos.current.resumenFinal = () => {
        setEstadoSeguro('RESUMEN_FINAL');
        if (recognitionRef.current) recognitionRef.current.continuous = true;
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

    pasos.current.generarOrden = async () => {
        setEstadoSeguro('GENERAR_ORDEN');
        const of = orderFormRef.current;
        const items = of.itemsForm.filter(it => it.cantidad > 0);

        if (!of.cliente) {
            hablar('Falta el nombre del cliente.');
            return pasos.current.pedirCliente();
        }
        if (items.length === 0) {
            hablar('No hay productos en el pedido.');
            return pasos.current.pedirProductos();
        }

        try {
            await of.crearPedido();
            hablar('Pedido creado.');
            // Apagar tras crear
            setTimeout(() => {
                apagar();
            }, 800);
        } catch (err) {
            if (err.message === 'FALTA_ANTICIPO') {
                hablar('Falta el monto del anticipo.');
                return pasos.current.preguntarMontoAnticipo();
            }
            hablar('No se pudo crear el pedido.');
            console.error(err);
        }
    };

    const limpiarNombre = (n) => n.replace(/[^\x00-\x7F]/g, '').trim();

    // ----------------------------------------------------------
    // MANEJO DE FRASES POR ESTADO
    // ----------------------------------------------------------
    const manejarFrase = async (fraseOriginal) => {
        const frase = normalizar(fraseOriginal);
        const of = orderFormRef.current;
        const est = estadoRef.current;

        // Comandos globales
        if (/(cancelar|detener|apagar|desactivar)/.test(frase) && est !== 'DICTAR_NOTA') {
            hablar('Asistente desactivado.');
            return apagar();
        }

        // "resumen" solo en RESUMEN_FINAL (según usuario)
        if (est === 'RESUMEN_FINAL') {
            if (/generar orden|generar la orden|confirmar|crear pedido/.test(frase)) {
                return pasos.current.generarOrden();
            }
            if (/resumen/.test(frase)) {
                return pasos.current.resumenFinal();
            }
            hablar('Diga generar orden para confirmar, o resumen para escucharlo de nuevo.');
            return;
        }

        // ------------------ PEDIR_CLIENTE ------------------
        if (est === 'PEDIR_CLIENTE') {
            // cualquier frase no vacía es el nombre
            if (frase.length > 0) {
                of.setCliente(fraseOriginal.trim());
                hablar(`Perfecto, ${fraseOriginal.trim()}.`);
                return pasos.current.pedirProductos();
            }
            hablar('No escuché el nombre. ¿A nombre de quién es el pedido?');
            return;
        }

        // ------------------ PEDIR_PRODUCTOS ------------------
        if (est === 'PEDIR_PRODUCTOS') {
            if (esTerminarPedido(frase)) {
                if (of.itemsForm.every(it => it.cantidad === 0)) {
                    hablar('Aún no hay productos. Diga los productos del pedido.');
                    return;
                }
                return pasos.current.preguntarAnticipo();
            }

            const encontrados = extraerProductos(fraseOriginal);
            if (encontrados.length === 0) {
                hablar('No tengo eso en el menú. Los productos son pirujitos, pirujos grande, pastelitos, dulce, torta y lagarto.');
                return;
            }

            // Agregar todos
            const nuevos = of.itemsForm.map(it => {
                const match = encontrados.find(e => e.menu === it.nombre);
                if (match) return { ...it, cantidad: (it.cantidad || 0) + match.cant;
                return it;
            });
            of.setItemsForm(nuevos);

            const confirmacion = encontrados
                .map(e => `${e.cant} ${limpiarNombre(e.menu)}`)
                .join(' y ');
            hablar(`Agregado: ${confirmacion}.`);
            return pasos.current.preguntarMas();
        }

        // ------------------ PREGUNTAR_MAS ------------------
        if (est === 'PREGUNTAR_MAS') {
            if (esTerminarPedido(frase) || esNegativo(frase)) {
                return pasos.current.preguntarAnticipo();
            }
            if (esAfirmativo(frase) || esMas(frase)) {
                return pasos.current.pedirProductos();
            }
            // Si dicta un producto directo, lo agregamos
            const encontrados = extraerProductos(fraseOriginal);
            if (encontrados.length > 0) {
                const nuevos = of.itemsForm.map(it => {
                    const match = encontrados.find(e => e.menu === it.nombre);
                    if (match) return { ...it, cantidad: (it.cantidad || 0) + match.cant };
                    return it;
                });
                of.setItemsForm(nuevos);
                const confirmacion = encontrados
                    .map(e => `${e.cant} ${limpiarNombre(e.menu)}`)
                    .join(' y ');
                hablar(`Agregado: ${confirmacion}.`);
                return pasos.current.preguntarMas();
            }
            hablar('¿Algo más?');
            return;
        }

        // ------------------ PREGUNTAR_ANTICIPO ------------------
        if (est === 'PREGUNTAR_ANTICIPO') {
            if (esAfirmativo(frase)) return pasos.current.preguntarMontoAnticipo();
            if (esNegativo(frase)) return pasos.current.preguntarPagado();
            hablar('¿Hay anticipo? Responda sí o no.');
            return;
        }

        // ------------------ PREGUNTAR_MONTO_ANTICIPO ------------------
        if (est === 'PREGUNTAR_MONTO_ANTICIPO') {
            const monto = extraerMonto(fraseOriginal);
            if (isNaN(monto) || monto <= 0) {
                hablar('No entendí el monto. Diga solo el número.');
                return;
            }
            of.setMontoAnticipo(String(monto));
            of.setMetodoPago('anticipo');
            hablar(`Anticipo de ${monto} quetzales registrado.`);
            return pasos.current.preguntarPagado();
        }

        // ------------------ PREGUNTAR_PAGADO ------------------
        if (est === 'PREGUNTAR_PAGADO') {
            if (esAfirmativo(frase)) {
                of.setMetodoPago('pagado');
                hablar('Marcado como pagado.');
                return pasos.current.preguntarNota();
            }
            if (esNegativo(frase)) {
                // Si ya había anticipo, se queda en anticipo. Si no, pendiente.
                if (of.metodoPago !== 'anticipo') {
                    of.setMetodoPago('pendiente');
                }
                hablar('Entendido.');
                return pasos.current.preguntarNota();
            }
            hablar('¿Ya está pagado? Responda sí o no.');
            return;
        }

        // ------------------ PREGUNTAR_NOTA ------------------
        if (est === 'PREGUNTAR_NOTA') {
            if (esAfirmativo(frase)) return pasos.current.dictarNota();
            if (esNegativo(frase)) {
                of.setNota('');
                return pasos.current.resumenFinal();
            }
            hablar('¿Alguna nota? Responda sí o no.');
            return;
        }

        // ------------------ DICTAR_NOTA ------------------
        if (est === 'DICTAR_NOTA') {
            if (timeoutNotaRef.current) {
                clearTimeout(timeoutNotaRef.current);
                timeoutNotaRef.current = null;
            }
            if (esNegativo(frase) || /sin nota|ninguna/.test(frase)) {
                of.setNota('');
                hablar('Sin nota.');
                return pasos.current.resumenFinal();
            }
            of.setNota(fraseOriginal.trim());
            hablar('Nota registrada.');
            return pasos.current.resumenFinal();
        }
    };

    const extraerMonto = (frase) => {
        const norm = normalizar(frase);
        const num = norm.match(/\d+(?:\.\d+)?/);
        if (num) return parseFloat(num[0]);
        // palabras
        const tokens = norm.split(/\s+/);
        for (const t of tokens) {
            const n = palabrasANumero(t);
            if (!isNaN(n)) return n;
        }
        return NaN;
    };

    // ----------------------------------------------------------
    // ACTIVAR / APAGAR
    // ----------------------------------------------------------
    const apagar = useCallback(() => {
        setModoVoz(false);
        modoVozRef.current = false;
        setEstadoSeguro('IDLE');
        if (timeoutHablandoRef.current) { clearTimeout(timeoutHablandoRef.current); timeoutHablandoRef.current = null; }
        if (timeoutNotaRef.current) { clearTimeout(timeoutNotaRef.current); timeoutNotaRef.current = null; }
        hablandoRef.current = false;
        if (recognitionRef.current) {
            try { recognitionRef.current.stop(); } catch (_) {}
            recognitionRef.current.continuous = true;
        }
        if (window.speechSynthesis) window.speechSynthesis.cancel();
        onDesactivar?.();
    }, [onDesactivar]);

    const activar = useCallback(() => {
        if (!soportado) return;
        if (modoVozRef.current) return;
        setModoVoz(true);
        modoVozRef.current = true;
        setEstadoSeguro('PEDIR_CLIENTE');
        try { recognitionRef.current.start(); } catch (_) {}
        hablar('Hola. Soy tu asistente de pedidos.', { forzar: true, onEnd: () => {
            // Tras el saludo, pedir cliente
            setTimeout(() => pasos.current.pedirCliente(), 100);
        }});
        onActivar?.();
    }, [soportado, hablar, onActivar]);

    const toggle = useCallback(() => {
        if (modoVozRef.current) apagar();
        else activar();
    }, [activar, apagar]);

    const cambiarVoz = (valor) => {
        setVozSeleccionada(valor);
        localStorage.setItem('vozSeleccionadaPRO', valor);
    };

    // Apagar cuando el componente que lo usa no esté activo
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
