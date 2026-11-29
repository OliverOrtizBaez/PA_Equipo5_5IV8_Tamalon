package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class ChatEnviarMensajeResponse {
    @SerializedName("mensaje")
    public ChatMensajeDto mensaje;
}
