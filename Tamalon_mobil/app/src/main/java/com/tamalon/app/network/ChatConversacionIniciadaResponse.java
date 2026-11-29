package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class ChatConversacionIniciadaResponse {
    @SerializedName("id_conversacion")
    public int idConversacion;

    @SerializedName("creada")
    public boolean creada;
}
