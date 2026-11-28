package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class IniciarJornadaRequest {
    @SerializedName("id_ruta")
    public Integer idRuta;

    public IniciarJornadaRequest(Integer idRuta) {
        this.idRuta = idRuta;
    }
}
