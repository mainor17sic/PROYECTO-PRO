import React from 'react';
import { useOrderForm } from '../context/OrderFormContext';
import VoiceAssistantButton from './VoiceAssistantButton';

const OrderForm = ({ productos, onSuccess }) => {
    const {
        cliente, setCliente,
        nota, setNota,
        metodoPago, setMetodoPago,
        montoAnticipo, setMontoAnticipo,
        itemsForm, setItemsForm,
        totalCuenta,
        crearPedido
    } = useOrderForm();

    const handleCrearPedido = async () => {
        try {
            await crearPedido();
            onSuccess?.();
        } catch (err) {
            if (err.message === 'FALTAN_DATOS') return alert("Faltan datos: Cliente o Productos");
            if (err.message === 'FALTA_ANTICIPO') return alert("Por favor ingresa el monto del anticipo");
            console.error("Error al crear pedido:", err);
            alert("Error al conectar con la base de datos.");
        }
    };

    const handleCantidadChange = (index, valor) => {
        const nuevosItems = [...itemsForm];
        nuevosItems[index].cantidad = parseInt(valor) || 0;
        setItemsForm(nuevosItems);
    };

    return (
        <div className="bg-white rounded-[2.5rem] p-6 md:p-8 shadow-sm border border-slate-100 view-transition">
            <div className="text-center mb-8 relative">
                <VoiceAssistantButton activo={true} />
                <h1 className="text-2xl md:text-3xl font-serif italic text-slate-800 tracking-tight leading-none">
                    REGISTRO <span className="font-sans font-black not-italic text-blue-600">PANADERIA</span>
                </h1>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* COLUMNA IZQUIERDA: datos + productos */}
                <div className="space-y-4">
                    <input
                        className="w-full p-4 bg-slate-50 rounded-2xl font-bold outline-none border-2 border-transparent focus:border-blue-100 transition-all"
                        placeholder="Nombre del Cliente"
                        value={cliente}
                        onChange={e => setCliente(e.target.value)}
                    />

                    <div className="grid grid-cols-3 gap-2">
                        {[
                            { id: 'pendiente', label: 'Deuda' },
                            { id: 'anticipo', label: 'Anticipo' },
                            { id: 'pagado', label: 'Pagado' }
                        ].map((t) => (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setMetodoPago(t.id)}
                                className={`py-3 rounded-xl text-[10px] font-black uppercase transition-all ${
                                    metodoPago === t.id
                                        ? 'bg-blue-600 text-white shadow-md'
                                        : 'bg-slate-50 text-slate-400 border border-slate-100'
                                }`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>

                    {metodoPago === 'anticipo' && (
                        <input
                            type="number"
                            className="w-full p-4 bg-blue-50 rounded-2xl text-blue-700 font-black outline-none border-2 border-blue-200 animate-pulse"
                            placeholder="Monto del anticipo Q"
                            value={montoAnticipo}
                            onChange={e => setMontoAnticipo(e.target.value)}
                        />
                    )}

                    <textarea
                        className="w-full p-4 bg-slate-50 rounded-2xl text-sm font-medium outline-none h-16 resize-none border-2 border-transparent focus:border-blue-100 transition-all"
                        placeholder="NOTA (Opcional)..."
                        value={nota}
                        onChange={e => setNota(e.target.value)}
                    />

                    <div className="space-y-2">
                        <p className="text-[10px] font-black text-slate-400 uppercase ml-2">Productos</p>
                        {itemsForm.map((it, idx) => (
                            <div key={it.nombre} className="flex items-center justify-between p-3 bg-slate-50/50 rounded-2xl border border-slate-100">
                                <span className="font-bold text-slate-600 text-xs uppercase">{it.nombre}</span>
                                <div className="flex items-center gap-3">
                                    <input
                                        type="number"
                                        className="w-12 bg-white rounded-xl py-2 text-center font-black text-blue-600 shadow-sm border-none focus:ring-2 focus:ring-blue-100"
                                        value={it.cantidad === 0 ? "" : it.cantidad}
                                        onChange={e => handleCantidadChange(idx, e.target.value)}
                                    />
                                    <span className="text-[10px] font-black text-slate-300">Q{it.precio}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* COLUMNA DERECHA: totales + botón */}
                <div className="space-y-4 lg:sticky lg:top-24 h-fit">
                    <div className="bg-slate-900 p-6 rounded-[2rem] text-white flex justify-between items-center shadow-xl">
                        <div>
                            <p className="text-[9px] font-black text-slate-400 uppercase">Total Orden</p>
                            <p className="text-2xl font-black">Q{totalCuenta.toFixed(2)}</p>
                        </div>
                        {metodoPago === 'anticipo' && (
                            <div className="text-right">
                                <p className="text-[9px] font-black text-blue-400 uppercase">Resta Cobrar</p>
                                <p className="text-lg font-bold">Q{(totalCuenta - Number(montoAnticipo)).toFixed(2)}</p>
                            </div>
                        )}
                    </div>

                    <button
                        onClick={handleCrearPedido}
                        disabled={totalCuenta === 0}
                        className={`w-full py-5 rounded-[2rem] font-black uppercase tracking-widest tap-soft shadow-xl transition-all ${
                            totalCuenta === 0
                                ? 'bg-slate-200 text-slate-400'
                                : 'bg-blue-600 text-white active:scale-95'
                        }`}
                    >
                        Generar Orden
                    </button>
                </div>
            </div>
        </div>
    );
};

export default OrderForm;