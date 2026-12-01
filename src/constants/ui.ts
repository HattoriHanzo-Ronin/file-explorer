const BACK_EXIT_INTERVAL = 1000;
const BACK_EXIT_MESSAGE = "Presiona otra vez para salir";
const UPLOAD_LOGIN_REQUIRED_MESSAGE = "Debe iniciar sesión para subir archivos";

const FILE_SEARCH_TEXTS = Object.freeze({
    toggle: "Buscar archivos",
    clear: "Limpiar filtros",
    name: "Nombre del archivo",
    extensions: "Extensiones",
    allExtensions: "Todas las extensiones",
    noExtension: "Sin extensión",
    empty: "No hay coincidencias"
} as const);

export { FILE_SEARCH_TEXTS, BACK_EXIT_INTERVAL, BACK_EXIT_MESSAGE, UPLOAD_LOGIN_REQUIRED_MESSAGE };
