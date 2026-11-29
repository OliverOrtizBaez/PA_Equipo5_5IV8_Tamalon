package com.tamalon.app;

import com.google.gson.Gson;
import com.tamalon.app.network.ChatBandejaResponse;
import com.tamalon.app.network.ChatMensajesResponse;

import org.junit.Test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;

public class ChatUnitTest {

    @Test
    public void testBandejaJsonMapping() {
        String json = "{\n" +
                "  \"conversaciones\": [\n" +
                "    {\n" +
                "      \"id_conversacion\": 45,\n" +
                "      \"contraparte\": {\n" +
                "        \"id_usuario\": 123,\n" +
                "        \"nombre_completo\": \"Juan Pérez\",\n" +
                "        \"foto_perfil\": null\n" +
                "      },\n" +
                "      \"ultimo_mensaje\": {\n" +
                "        \"id_mensaje\": 900,\n" +
                "        \"texto\": \"Hola vendedor\",\n" +
                "        \"fecha\": \"10:00\",\n" +
                "        \"es_mio\": false\n" +
                "      },\n" +
                "      \"no_leidos\": 2\n" +
                "    }\n" +
                "  ],\n" +
                "  \"total\": 1,\n" +
                "  \"pagina\": 1,\n" +
                "  \"limite\": 20\n" +
                "}";

        Gson gson = new Gson();
        ChatBandejaResponse response = gson.fromJson(json, ChatBandejaResponse.class);

        assertNotNull(response);
        assertEquals(1, response.total);
        assertEquals(1, response.conversaciones.size());
        assertEquals(45, response.conversaciones.get(0).idConversacion);
        assertEquals("Juan Pérez", response.conversaciones.get(0).contraparte.nombreCompleto);
        assertEquals(2, response.conversaciones.get(0).noLeidos);
        assertEquals("Hola vendedor", response.conversaciones.get(0).ultimoMensaje.texto);
    }

    @Test
    public void testMensajesJsonMapping() {
        String json = "{\n" +
                "  \"mensajes\": [\n" +
                "    {\n" +
                "      \"id_mensaje\": 901,\n" +
                "      \"id_emisor\": 123,\n" +
                "      \"es_mio\": true,\n" +
                "      \"texto\": \"Hola cliente\",\n" +
                "      \"fecha\": \"10:01\"\n" +
                "    }\n" +
                "  ],\n" +
                "  \"hay_mas_antiguos\": false\n" +
                "}";

        Gson gson = new Gson();
        ChatMensajesResponse response = gson.fromJson(json, ChatMensajesResponse.class);

        assertNotNull(response);
        assertEquals(false, response.hayMasAntiguos);
        assertEquals(1, response.mensajes.size());
        assertEquals(901, response.mensajes.get(0).idMensaje);
        assertEquals(true, response.mensajes.get(0).esMio);
        assertEquals("Hola cliente", response.mensajes.get(0).texto);
    }
}
