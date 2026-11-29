package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;
import java.util.List;

public class ChatMensajesResponse {
    @SerializedName("mensajes")
    public List<ChatMensajeDto> mensajes;

    @SerializedName("hay_mas_antiguos")
    public boolean hayMasAntiguos;
}
