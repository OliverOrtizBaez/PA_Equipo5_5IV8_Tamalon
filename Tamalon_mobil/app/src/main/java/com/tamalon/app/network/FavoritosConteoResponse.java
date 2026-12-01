package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class FavoritosConteoResponse {
    @SerializedName("id_vendedor")
    public int idVendedor;

    @SerializedName("total_favoritos")
    public int totalFavoritos;
}
