import React, { useState, useEffect, useRef } from 'react';
import { db } from './services/firebase';
import { generarRecibo } from './services/pdfService';
import './App.css';
import Navbar from './components/Navbar';
import OrderForm from './components/OrderForm';
import OrderList from './components/OrderList';
import Summary from './components/Summary';
import SearchFab from './components/SearchFab';
import { OrderFormProvider } from './context/OrderFormContext';

const PRODUCTOS_MENU = [
    { nombre: "Pirujo 🥖", precio: 1 },
    { nombre: "Pirujos Grande 🥖", precio: 15 },
    { nombre: "Pastelitos 🥯", precio: 2 },
    { nombre: "Dulce 🥐", precio: 1 },
    { nombre: "Torta Pequeña 🍪", precio: 20 },
    { nombre: "Torta Grande 🍪", precio: 25 },
    { nombre: "Lagarto 🐊", precio: 15 }
];

function App() {
    const [pedidos, setPedidos] = useState([]);
    const [view, setView] = useState("crear");
    const [searchTerm, setSearchTerm] = useState("");
    const [showSearchBox, setShowSearchBox] = useState(false);

    const [alertasPedidos, setAlertasPedidos] = useState([]);
    const esCargaInicial = useRef(true);

    const reproducirTimbre = () => {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();

            const osc1 = ctx.createOscillator();
            const gain1 = ctx.createGain();
            osc1.type = 'sine';
            osc1.frequency.setValueAtTime(880, ctx.currentTime);
            gain1.gain.setValueAtTime(0.3, ctx.currentTime);
            gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
            osc1.connect(gain1);
            gain1.connect(ctx.destination);
            osc1.start();
            osc1.stop(ctx.currentTime + 0.4);

            const osc2 = ctx.createOscillator();
            const gain2 = ctx.createGain();
            osc2.type = 'sine';
            osc2.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.15);
            gain2.gain.setValueAtTime(0.3, ctx.currentTime + 0.15);
            gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.65);
            osc2.connect(gain2);
            gain2.connect(ctx.destination);
            osc2.start(ctx.currentTime + 0.15);
            osc2.stop(ctx.currentTime + 0.65);
        } catch (e) {
            console.warn("Audio bloqueado temporalmente por el navegador", e);
        }
    };

    const lanzarAlertaInterna = (idPedido, pedido) => {
        const notificadosCache = JSON.parse(localStorage.getItem('marvin_pedidos_notificados') || '[]');
        if (notificadosCache.includes(idPedido)) return;

        const cliente = pedido.cliente || "Cliente";
        const total = pedido.items
            ? pedido.items.reduce((acc, item) => acc + (item.cantidad * item.precio), 0)
            : 0;

        const nuevaAlerta = {
            idUnico: `${idPedido}-${Math.random()}`,
            correlativo: pedido.correlativo || 'S/N',
            cliente,
            total: total.toFixed(2)
        };

        setAlertasPedidos(prev => [...prev, nuevaAlerta]);

        if ('vibrate' in navigator) navigator.vibrate([300, 150, 300]);
        reproducirTimbre();

        notificadosCache.push(idPedido);
        if (notificadosCache.length > 100) notificadosCache.shift();
        localStorage.setItem('marvin_pedidos_notificados', JSON.stringify(notificadosCache));
    };

    const cerrarAlerta = (idUnico) => {
        setAlertasPedidos(prev => prev.filter(alerta => alerta.idUnico !== idUnico));
    };

    useEffect(() => {
        const unsubscribe = db.collection("pedidos")
            .orderBy("timestamp", "desc")
            .onSnapshot(snap => {
                const nuevosPedidos = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

                if (esCargaInicial.current) {
                    snap.docs.forEach(doc => lanzarAlertaInterna(doc.id, doc.data()));
                    esCargaInicial.current = false;
                } else {
                    snap.docChanges().forEach(change => {
                        if (change.type === "added") {
                            lanzarAlertaInterna(change.doc.id, change.doc.data());
                        }
                    });
                }

                setPedidos(nuevosPedidos);
            });

        return () => unsubscribe();
    }, []);

    const toggleEstado = (id, campo, valor) => {
        const pass = prompt("PIN:");
        if (pass === "00") {
            const nuevoValor = !valor;
            db.collection("pedidos").doc(id).update({ [campo]: nuevoValor });

            if (campo === 'entregado' && nuevoValor === true) {
                window.confetti({ particleCount: 150, origin: { x: 0.5, y: 0.8 } });
            }
        }
    };

    return (
        <OrderFormProvider productos={PRODUCTOS_MENU}>
            <div className="max-w-md md:max-w-3xl lg:max-w-5xl mx-auto min-h-screen pb-32 relative">

                <div className="fixed top-4 left-1/2 transform -translate-x-1/2 z-50 w-11/12 max-w-sm md:max-w-md space-y-2">
                    {alertasPedidos.map((alerta) => (
                        <div
                            key={alerta.idUnico}
                            onClick={() => {
                                setView('agenda');
                                cerrarAlerta(alerta.idUnico);
                            }}
                            className="bg-blue-600 text-white px-4 py-3 rounded-2xl shadow-2xl border-2 border-blue-300 flex items-center justify-between cursor-pointer animate-bounce"
                        >
                            <div className="flex items-center space-x-3">
                                <span className="text-2xl">🥐</span>
                                <div>
                                    <p className="font-bold text-sm uppercase tracking-wide">
                                        ¡Nuevo Pedido #{alerta.correlativo}!
                                    </p>
                                    <p className="text-xs text-blue-100">
                                        {alerta.cliente} • <strong>Q{alerta.total}</strong>
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={(e) => {
                                    e.stopPropagation();
                                    cerrarAlerta(alerta.idUnico);
                                }}
                                className="text-white font-bold text-lg px-2 hover:text-blue-200"
                            >
                                ✕
                            </button>
                        </div>
                    ))}
                </div>

                <Navbar view={view} setView={setView} />

                <div className="pt-24 px-4 md:px-8 view-transition">
                    {view === 'crear' && (
                        <OrderForm
                            productos={PRODUCTOS_MENU}
                            onSuccess={() => setView('agenda')}
                        />
                    )}

                    {(view === 'agenda' || view === 'entregas') && (
                        <OrderList
                            pedidos={pedidos}
                            view={view}
                            searchTerm={searchTerm}
                            onToggleEstado={toggleEstado}
                            onPrint={generarRecibo}
                        />
                    )}

                    {view === 'resumen' && (
                        <Summary pedidos={pedidos} />
                    )}
                </div>

                <SearchFab
                    view={view}
                    showSearchBox={showSearchBox}
                    setShowSearchBox={setShowSearchBox}
                    searchTerm={searchTerm}
                    setSearchTerm={setSearchTerm}
                />
            </div>
        </OrderFormProvider>
    );
}

export default App;
