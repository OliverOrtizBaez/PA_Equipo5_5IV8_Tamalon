package com.tamalon.app.ui;

import static org.junit.Assert.assertEquals;

import com.tamalon.app.network.ChatMensajeDto;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public class ChatActivityTest {
    @Test
    public void ordenarMensajesPorFechaDejaLosMasNuevosAlFinal() {
        ChatMensajeDto segundo = mensaje(8, "2026-12-01T10:02:00Z");
        ChatMensajeDto primero = mensaje(9, "2026-12-01T10:01:00Z");
        ChatMensajeDto desempate = mensaje(10, "2026-12-01T10:02:00Z");
        List<ChatMensajeDto> mensajes = new ArrayList<>(Arrays.asList(segundo, primero, desempate));

        ChatActivity.ordenarMensajesPorFecha(mensajes);

        assertEquals(Arrays.asList(primero, segundo, desempate), mensajes);
    }

    private ChatMensajeDto mensaje(long id, String fecha) {
        ChatMensajeDto mensaje = new ChatMensajeDto();
        mensaje.idMensaje = id;
        mensaje.fecha = fecha;
        return mensaje;
    }
}
