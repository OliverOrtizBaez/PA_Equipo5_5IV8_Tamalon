package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class RegisterRequest {
    @SerializedName("nombre")
    public String nombre;

    @SerializedName("apellidos")
    public String apellidos;

    @SerializedName("correo")
    public String correo;

    @SerializedName("contrasena")
    public String contrasena;

    @SerializedName("confirmar_contrasena")
    public String confirmarContrasena;

    @SerializedName("id_tipo_vendedor")
    public Integer idTipoVendedor;

    public RegisterRequest(String nombre, String apellidos, String correo, String contrasena, String confirmarContrasena, Integer idTipoVendedor) {
        this.nombre = nombre;
        this.apellidos = apellidos;
        this.correo = correo;
        this.contrasena = contrasena;
        this.confirmarContrasena = confirmarContrasena;
        this.idTipoVendedor = idTipoVendedor;
    }
}
