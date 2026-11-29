package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class ChatUltimoMensaje {
    @SerializedName("id_mensaje")
    public long idMensaje;

    @SerializedName("texto")
    public String texto;

    @SerializedName("fecha")
    public String fecha;

    @SerializedName("es_mio")
    public boolean esMio;
}
