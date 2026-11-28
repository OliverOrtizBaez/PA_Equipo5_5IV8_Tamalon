package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;
import java.util.List;

public class RutaDto {
    @SerializedName("id_ruta")
    public int idRuta;

    @SerializedName("id_vendedor")
    public int idVendedor;

    @SerializedName("nombre")
    public String nombre;

    @SerializedName("dia_semana")
    public String diaSemana;

    @SerializedName("hora_inicio")
    public String horaInicio;

    @SerializedName("hora_fin")
    public String horaFin;

    @SerializedName("horario")
    public String horario;

    @SerializedName("estado")
    public String estado;

    @SerializedName("waypoints")
    public List<WaypointDto> waypoints;
}
