import React from 'react';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';
import { useOrderForm } from '../context/OrderFormContext';

const VoiceAssistantButton = ({ activo }) => {
    const orderForm = useOrderForm();

    const {
        modoVoz,
        estado,
        soportado,
        voces,
        vozSeleccionada,
        cambiarVoz,
        toggle
    } = useVoiceAssistant({
        activo,
        orderForm
    });

    return (
        <div className="flex flex-col items-center mb-4">
            <button
                type="button"
                onClick={toggle}
                disabled={!soportado}
                title={soportado ? "Asistente de voz" : "Voz no soportada en este navegador"}
                className={`inline-flex items-center justify-center w-12 h-12 rounded-full mb-2 transition-all ${
                    modoVoz
                        ? 'bg-emerald-500 shadow-lg shadow-emerald-200 animate-pulse'
                        : soportado
                            ? 'bg-amber-50 hover:bg-amber-100'
                            : 'bg-slate-100 opacity-50 cursor-not-allowed'
                }`}
            >
                <span className="text-2xl">🥐</span>
            </button>

            {modoVoz && (
                <select
                    value={vozSeleccionada}
                    onChange={(e) => cambiarVoz(e.target.value)}
                    className="text-[10px] bg-slate-50 border border-slate-200 rounded-full px-3 py-1 font-bold text-slate-600"
                    title="Elegir voz del asistente"
                >
                    <option value="default">🔊 Voz por defecto</option>
                    {voces.map((v, i) => (
                        <option key={i} value={String(i)}>
                            {v.name} ({v.lang})
                        </option>
                    ))}
                </select>
            )}
        </div>
    );
};

export default VoiceAssistantButton;