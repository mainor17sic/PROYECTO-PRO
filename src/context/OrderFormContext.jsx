import React, { createContext, useContext, useState, useMemo, useCallback } from 'react';
import { db, fb } from '../services/firebase';

const OrderFormContext = createContext(null);

export const useOrderForm = () => {
    const ctx = useContext(OrderFormContext);
    if (!ctx) throw new Error('useOrderForm debe usarse dentro de OrderFormProvider');
    return ctx;
};

export const OrderFormProvider = ({ productos, children }) => {
    const [cliente, setCliente] = useState('');
    const [nota, setNota] = useState('');
    const [metodoPago, setMetodoPago] = useState('pendiente');
    const [montoAnticipo, setMontoAnticipo] = useState('');
    const [itemsForm, setItemsForm] = useState(
        productos.map(p => ({ ...p, cantidad: 0 }))
    );

    const totalCuenta = useMemo(
        () => itemsForm.reduce((acc, it) => acc + (it.cantidad * it.precio), 0),
        [itemsForm]
    );

    const totalProductos = useMemo(
        () => itemsForm.reduce((acc, it) => acc + (it.cantidad || 0), 0),
        [itemsForm]
    );

    const resetForm = useCallback(() => {
        setCliente('');
        setNota('');
        setMetodoPago('pendiente');
        setMontoAnticipo('');
        setItemsForm(productos.map(p => ({ ...p, cantidad: 0 })));
    }, [productos]);

    const crearPedido = useCallback(async () => {
        const items = itemsForm.filter(it => it.cantidad > 0);
        if (!cliente || items.length === 0) {
            throw new Error('FALTAN_DATOS');
        }
        if (metodoPago === 'anticipo' && !montoAnticipo) {
            throw new Error('FALTA_ANTICIPO');
        }

        const counterRef = db.collection('config').doc('counter');
        const docCounter = await counterRef.get();
        let nextCorrelativo = 1;
        if (docCounter.exists) {
            nextCorrelativo = (Number(docCounter.data().last) || 0) + 1;
        }

        await db.collection('pedidos').add({
            correlativo: nextCorrelativo,
            cliente: cliente.trim(),
            nota: nota.trim(),
            items,
            total: totalCuenta,
            estadoPago: metodoPago,
            anticipoValor: metodoPago === 'anticipo' ? Number(montoAnticipo) : 0,
            pagado: metodoPago === 'pagado',
            fecha: new Date().toLocaleString([], {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit'
            }),
            timestamp: fb.firestore.FieldValue.serverTimestamp(),
            entregado: false
        });

        await counterRef.set({ last: nextCorrelativo });

        if (window.confetti) {
            window.confetti({
                particleCount: 100,
                spread: 70,
                origin: { y: 0.6 },
                colors: ['#2563eb', '#fbbf24', '#10b981']
            });
        }

        resetForm();
        return nextCorrelativo;
    }, [cliente, nota, itemsForm, totalCuenta, metodoPago, montoAnticipo, resetForm]);

    const value = {
        cliente, setCliente,
        nota, setNota,
        metodoPago, setMetodoPago,
        montoAnticipo, setMontoAnticipo,
        itemsForm, setItemsForm,
        totalCuenta, totalProductos,
        crearPedido, resetForm
    };

    return (
        <OrderFormContext.Provider value={value}>
            {children}
        </OrderFormContext.Provider>
    );
};
