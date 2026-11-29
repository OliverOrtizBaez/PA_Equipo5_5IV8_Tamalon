package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class ChatEnviarMensajeRequest {
    @SerializedName("texto")
    public String texto;

    public ChatEnviarMensajeRequest(String texto) {
        this.texto = texto;
    }
}
