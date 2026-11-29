package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class ChatConversacionDto {
    @SerializedName("id_conversacion")
    public int idConversacion;

    @SerializedName("contraparte")
    public ChatContraparte contraparte;

    @SerializedName("ultimo_mensaje")
    public ChatUltimoMensaje ultimoMensaje;

    @SerializedName("no_leidos")
    public int noLeidos;
}
