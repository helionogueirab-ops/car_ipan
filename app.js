/**
 * ==========================================================================
 * GEOPORTAL WEBGIS CORE APPLICATION LOGIC
 * Framework-free Vanilla JS with Leaflet, Turf.js, Chart.js
 * ==========================================================================
 */

// Estado Global do Aplicativo
const appState = {
    map: null,
    baseMaps: {},
    layers: new Map(), // Armazena id -> objeto da camada
    activeLayerId: null,
    drawItems: null,
    drawControls: {},
    activeDrawHandler: null,
    analyticsChart: null,
    carCharts: {
        status: null,
        mfClass: null,
        areaStatus: null
    },
    colorPalette: [
        '#00e5ff', // Ciano Neon
        '#10b981', // Esmeralda
        '#a855f7', // Roxo
        '#f97316', // Laranja
        '#3b82f6', // Azul Royal
        '#eab308', // Amarelo
        '#ec4899', // Rosa Pink
        '#06b6d4', // Turquesa
        '#14b8a6', // Teal
        '#f43f5e'  // Vermelho Rosa
    ],
    colorIndex: 0
};

// Dicionário de tradução e profissionalização dos atributos das camadas (Ex: CAR)
const propertyLabels = {
    'cod_imovel': 'Código do Imóvel',
    'num_area': 'Área Registrada (ha)',
    'mod_fiscal': 'Módulo Fiscal (MF)',
    'des_condic': 'Situação da Análise',
    'ind_status': 'Status do Registro',
    'ind_tipo': 'Tipo de Imóvel',
    'cod_tema': 'Código do Tema',
    'nom_tema': 'Nome do Tema',
    'municipio': 'Município',
    'cod_estado': 'Estado (UF)',
    'dat_criaca': 'Data de Criação',
    'dat_atuali': 'Data de Atualização',
    'Área Calculada (m²)': 'Área Calculada (m²)',
    'Área (Hectares)': 'Área Calculada (ha)',
    'Comprimento Calculado (m)': 'Comprimento Calculado (m)'
};

// Inicialização Geral ao Carregar a Página
document.addEventListener('DOMContentLoaded', () => {
    initMap();
    setupEventListeners();
    setupDrawingTools();
    // Auto-carregamento dos arquivos locais na inicialização
    autoLoadProjectLayers();
});

/**
 * 1. INICIALIZAÇÃO DO MAPA E MAPAS DE BASE
 */
function initMap() {
    // Coordenadas padrão centralizadas próximo a Ipanguaçu, RN (-5.5268, -36.8557)
    const defaultCenter = [-5.52, -36.85];
    const defaultZoom = 12;

    appState.map = L.map('map', {
        zoomControl: false, // Vamos reposicionar o controle de zoom
        attributionControl: true
    }).setView(defaultCenter, defaultZoom);

    // Reposiciona o controle de zoom para o canto superior direito
    L.control.zoom({ position: 'topright' }).addTo(appState.map);

    // Definição das Camadas de Fundo (Base Maps)
    appState.baseMaps.osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap contributors'
    });

    appState.baseMaps['carto-light'] = L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 20,
        attribution: '© CartoDB'
    });

    appState.baseMaps['carto-dark'] = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        maxZoom: 20,
        attribution: '© CartoDB'
    });

    appState.baseMaps.satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: 'Tiles © Esri'
    });

    // Adiciona o mapa base inicial (OSM)
    appState.baseMaps.osm.addTo(appState.map);

    // Inicializa Grupo para Desenhos e Medições
    appState.drawItems = new L.FeatureGroup();
    appState.map.addLayer(appState.drawItems);

    // Escuta do movimento do mouse para atualizar coordenadas no Header
    appState.map.on('mousemove', (e) => {
        const coordsText = `Lat: ${e.latlng.lat.toFixed(6)}, Lon: ${e.latlng.lng.toFixed(6)}`;
        document.getElementById('coords-val').innerText = coordsText;
    });
}

/**
 * 2. CONFIGURAÇÃO DOS COMPONENTES E EVENTOS DA INTERFACE (UI)
 */
function setupEventListeners() {
    // 2.1. Controle de Pastas e Arquivos (Uploads)
    const folderInput = document.getElementById('folder-input');
    const filesInput = document.getElementById('files-input');
    const dropZone = document.getElementById('drop-zone');

    folderInput.addEventListener('change', (e) => handleFileSelection(e.target.files));
    filesInput.addEventListener('change', (e) => handleFileSelection(e.target.files));

    // Eventos Drag & Drop
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('dragover');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length > 0) {
            handleFileSelection(e.dataTransfer.files);
        }
    });

    // 2.2. Botão de Carregamento Rápido (Ipanguaçu Local)
    document.getElementById('btn-quick-load').addEventListener('click', loadLocalIpanguacuFile);

    // 2.3. Resets e Retornos
    document.getElementById('btn-reset-welcome').addEventListener('click', () => {
        showScreen('welcome-screen');
    });

    // 2.4. Alternância do Painel Lateral (Sidebar)
    const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    const sidebar = document.getElementById('sidebar');
    const sidebarIcon = document.getElementById('sidebar-toggle-icon');

    btnToggleSidebar.addEventListener('click', () => {
        sidebar.classList.toggle('collapsed');
        if (sidebar.classList.contains('collapsed')) {
            sidebarIcon.className = 'fa-solid fa-chevron-right';
        } else {
            sidebarIcon.className = 'fa-solid fa-chevron-left';
        }
        setTimeout(() => appState.map.invalidateSize(), 300);
    });

    // 2.5. Alternância do Painel da Tabela (Bottom Table)
    const btnToggleTable = document.getElementById('btn-toggle-table');
    const tablePanel = document.getElementById('attribute-table-panel');
    const tableIcon = document.getElementById('table-toggle-icon');
    const tableHeader = document.querySelector('.table-header');

    // Toggle ao clicar no header da tabela
    tableHeader.addEventListener('click', (e) => {
        // Evita disparar se clicar em botões/inputs de controle
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON' || e.target.closest('button')) return;
        
        tablePanel.classList.toggle('collapsed');
        if (tablePanel.classList.contains('collapsed')) {
            tableIcon.className = 'fa-solid fa-chevron-up';
        } else {
            tableIcon.className = 'fa-solid fa-chevron-down';
        }
        setTimeout(() => appState.map.invalidateSize(), 300);
    });

    // 2.6. Controle de Basemaps do Mapa
    const basemapButtons = document.querySelectorAll('.basemap-btn');
    basemapButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            basemapButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            
            const selectedBase = btn.dataset.basemap;
            // Remove as outras camadas de base do mapa
            Object.keys(appState.baseMaps).forEach(key => {
                appState.map.removeLayer(appState.baseMaps[key]);
            });
            // Adiciona a nova
            appState.baseMaps[selectedBase].addTo(appState.map);
        });
    });

    // 2.7. Modais (Dashboard e Estilos)
    const btnOpenDashboard = document.getElementById('btn-open-dashboard');
    const btnCloseDashboard = document.getElementById('btn-close-dashboard');
    const dashboardModal = document.getElementById('dashboard-modal');

    // Elementos do Modal de Importação
    const importModal = document.getElementById('import-modal');
    const btnAddLayerSidebar = document.getElementById('btn-add-layer-sidebar');
    const btnCloseImport = document.getElementById('btn-close-import');
    const modalFolderInput = document.getElementById('modal-folder-input');
    const modalFilesInput = document.getElementById('modal-files-input');
    const modalDropZone = document.getElementById('modal-drop-zone');

    // Abre Modal de Importação pela Sidebar
    btnAddLayerSidebar.addEventListener('click', () => {
        importModal.style.display = 'flex';
    });

    btnCloseImport.addEventListener('click', () => {
        importModal.style.display = 'none';
    });

    modalFolderInput.addEventListener('change', (e) => {
        handleFileSelection(e.target.files);
        importModal.style.display = 'none';
    });

    modalFilesInput.addEventListener('change', (e) => {
        handleFileSelection(e.target.files);
        importModal.style.display = 'none';
    });

    modalDropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        modalDropZone.classList.add('dragover');
    });

    modalDropZone.addEventListener('dragleave', () => {
        modalDropZone.classList.remove('dragover');
    });

    modalDropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        modalDropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length > 0) {
            handleFileSelection(e.dataTransfer.files);
            importModal.style.display = 'none';
        }
    });

    // Abre Modal do Dashboard (Detecta se é camada de CAR)
    btnOpenDashboard.addEventListener('click', () => {
        const modalContent = document.querySelector('.dashboard-modal-content');
        const genericView = document.getElementById('generic-dashboard-view');
        const carView = document.getElementById('car-dashboard-view');
        const titleEl = document.getElementById('dashboard-modal-title');
        
        const activeLayerObj = appState.layers.get(appState.activeLayerId);
        
        if (activeLayerObj && checkIsCARLayer(activeLayerObj)) {
            // Exibe Dashboard do CAR
            genericView.style.display = 'none';
            carView.style.display = 'flex';
            modalContent.style.maxWidth = '950px';
            modalContent.style.height = '620px';
            titleEl.innerHTML = `<i class="fa-solid fa-chart-pie"></i> Dashboard - Cadastro Ambiental Rural (CAR)`;
            
            // Desenha estatísticas do CAR
            generateCARDashboardStats(activeLayerObj);
        } else {
            // Exibe Dashboard Genérico
            genericView.style.display = 'grid';
            carView.style.display = 'none';
            modalContent.style.maxWidth = '800px';
            modalContent.style.height = '500px';
            titleEl.innerHTML = `<i class="fa-solid fa-chart-pie"></i> Dashboard de Estatísticas`;
            
            populateDashboardSelectors();
        }
        dashboardModal.style.display = 'flex';
    });

    btnCloseDashboard.addEventListener('click', () => {
        dashboardModal.style.display = 'none';
    });

    // Fechar modais ao clicar fora
    window.addEventListener('click', (e) => {
        if (e.target === dashboardModal) dashboardModal.style.display = 'none';
        if (e.target === styleModal) styleModal.style.display = 'none';
        if (e.target === importModal) importModal.style.display = 'none';
    });

    // Elementos do Modal de Estilo
    const styleModal = document.getElementById('style-modal');
    const btnCloseStyle = document.getElementById('btn-close-style');
    const btnCancelStyle = document.getElementById('btn-cancel-style');
    const btnApplyStyle = document.getElementById('btn-apply-style');

    btnCloseStyle.addEventListener('click', () => styleModal.style.display = 'none');
    btnCancelStyle.addEventListener('click', () => styleModal.style.display = 'none');
    btnApplyStyle.addEventListener('click', applyLayerStyleFromModal);

    // Atualiza hex / text nos sliders de cores e opacidade do modal
    const fillCol = document.getElementById('style-fill-color');
    const fillColHex = document.getElementById('style-fill-color-hex');
    fillCol.addEventListener('input', () => fillColHex.value = fillCol.value);

    const strokeCol = document.getElementById('style-stroke-color');
    const strokeColHex = document.getElementById('style-stroke-color-hex');
    strokeCol.addEventListener('input', () => strokeColHex.value = strokeCol.value);

    const fillOp = document.getElementById('style-fill-opacity');
    const fillOpVal = document.getElementById('val-fill-opacity');
    fillOp.addEventListener('input', () => fillOpVal.innerText = `${Math.round(fillOp.value * 100)}%`);

    const strokeWt = document.getElementById('style-stroke-weight');
    const strokeWtVal = document.getElementById('val-stroke-weight');
    strokeWt.addEventListener('input', () => strokeWtVal.innerText = `${strokeWt.value}px`);

    const ptRad = document.getElementById('style-point-radius');
    const ptRadVal = document.getElementById('val-point-radius');
    ptRad.addEventListener('input', () => ptRadVal.innerText = `${ptRad.value}px`);

    // 2.8. Barra de Busca de Endereços (Nominatim)
    const btnSearch = document.getElementById('btn-search-address');
    const searchInput = document.getElementById('search-address');
    
    btnSearch.addEventListener('click', executeAddressSearch);
    searchInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') executeAddressSearch();
    });

    // 2.9. Tabela de Atributos Interativa
    document.getElementById('table-search-input').addEventListener('input', filterAttributeTable);
    document.getElementById('btn-zoom-selected').addEventListener('click', zoomToSelectedTableFeatures);
    document.getElementById('btn-export-table-csv').addEventListener('click', exportActiveLayerToCSV);

    // 2.10. Geoprocessamento (Análises Espaciais)
    document.getElementById('btn-run-buffer').addEventListener('click', runSpatialBuffer);
    document.getElementById('btn-run-centroid').addEventListener('click', runSpatialCentroid);
    document.getElementById('btn-run-bbox').addEventListener('click', runSpatialBBox);

    // 2.11. Dashboard Estatístico
    document.getElementById('chart-layer-select').addEventListener('change', handleDashboardLayerChange);
    document.getElementById('btn-generate-chart').addEventListener('click', generateAnalyticsChart);
}

/**
 * 3. PROCESSAMENTO DE ARQUIVOS GEOESPACIAIS (GeoJSON, KML, GPX, Shp.zip, CSV)
 */
function handleFileSelection(files) {
    if (files.length === 0) return;

    let filesLoadedCount = 0;
    const totalFiles = files.length;
    
    // Mostra indicador visual simples de carregamento
    const btnQuickLoad = document.getElementById('btn-quick-load');
    const originalBtnHTML = btnQuickLoad.innerHTML;
    btnQuickLoad.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Lendo arquivos da pasta...`;

    Array.from(files).forEach(file => {
        const fileName = file.name;
        const fileExt = fileName.substring(fileName.lastIndexOf('.')).toLowerCase();

        const reader = new FileReader();

        // 3.1. Formatos XML/Text (GeoJSON, KML, GPX, CSV)
        if (fileExt === '.geojson' || fileExt === '.json' || fileExt === '.kml' || fileExt === '.gpx' || fileExt === '.csv') {
            reader.onload = (e) => {
                const content = e.target.result;
                try {
                    parseAndAddLayer(content, fileName, fileExt);
                    filesLoadedCount++;
                    checkFinished(filesLoadedCount, totalFiles, originalBtnHTML);
                } catch (err) {
                    console.error(`Erro ao processar arquivo ${fileName}:`, err);
                    alert(`Falha ao carregar o arquivo "${fileName}": ${err.message || err}`);
                    checkFinished(filesLoadedCount, totalFiles, originalBtnHTML);
                }
            };
            reader.readAsText(file);
        }
        // 3.2. Formato Binário / Compressed Shapefile (.zip)
        else if (fileExt === '.zip') {
            reader.onload = (e) => {
                const arrayBuffer = e.target.result;
                try {
                    // ShpJS converte zip de Shapefiles para GeoJSON de forma transparente e rápida
                    shp(arrayBuffer).then((geojson) => {
                        parseAndAddLayer(geojson, fileName, '.shp');
                        filesLoadedCount++;
                        checkFinished(filesLoadedCount, totalFiles, originalBtnHTML);
                    }).catch(err => {
                        console.error(`Erro ao decodificar Shapefile comprimido ${fileName}:`, err);
                        alert(`Erro no Shapefile (.zip): Garanta que o arquivo contenha os arquivos .shp, .dbf, e .prj principais na raiz do zip.`);
                        checkFinished(filesLoadedCount, totalFiles, originalBtnHTML);
                    });
                } catch (err) {
                    console.error(`Falha no leitor de arquivos binários ${fileName}:`, err);
                    checkFinished(filesLoadedCount, totalFiles, originalBtnHTML);
                }
            };
            reader.readAsArrayBuffer(file);
        } else {
            // Ignora outros arquivos da pasta silenciosamente (.qmd, .pdf, imagens etc.)
            filesLoadedCount++;
            checkFinished(filesLoadedCount, totalFiles, originalBtnHTML);
        }
    });
}

// Auxiliar para restaurar botão ao terminar leitura da pasta
function checkFinished(current, total, originalHTML) {
    if (current >= total) {
        document.getElementById('btn-quick-load').innerHTML = originalHTML;
        
        // Se conseguimos carregar alguma camada, muda a tela
        if (appState.layers.size > 0) {
            showScreen('app-container');
            setTimeout(() => appState.map.invalidateSize(), 200);
        }
    }
}

/**
 * 3.3. Carregar Ipanguaçu de forma rápida caso esteja na pasta padrão
 */
function loadLocalIpanguacuFile() {
    // Tenta fazer o fetch dinâmico do arquivo relativo ao index.html
    fetch('ipanguacu.geojson')
        .then(response => {
            if (!response.ok) throw new Error('CORS ou Arquivo não encontrado');
            return response.text();
        })
        .then(dataText => {
            parseAndAddLayer(dataText, 'ipanguacu.geojson', '.geojson');
            showScreen('app-container');
            setTimeout(() => appState.map.invalidateSize(), 200);
        })
        .catch(err => {
            console.warn('Falha no carregamento dinâmico local (comum se aberto via file:// no Chrome):', err);
            // Avisa o usuário sobre como proceder se o CORS bloquear a leitura automática no navegador local
            alert("Aviso: O navegador bloqueou o carregamento automático por restrições locais de segurança (CORS).\n\nPara carregar o mapa de Ipanguaçu:\n1. Clique em 'Selecionar Pasta' ou 'Selecionar Arquivos'.\n2. Escolha o arquivo 'ipanguacu.geojson' na pasta de destino.");
        });
}

/**
 * 3.4. Parser central de arquivos espaciais
 */
function parseAndAddLayer(dataContent, fileName, extension) {
    let geojson = null;
    const baseName = fileName.replace(/\.[^/.]+$/, ""); // Remove extensão

    if (extension === '.geojson' || extension === '.json') {
        geojson = typeof dataContent === 'string' ? JSON.parse(dataContent) : dataContent;
    } 
    else if (extension === '.kml') {
        const domParser = new DOMParser();
        const xmlDoc = domParser.parseFromString(dataContent, 'text/xml');
        // toGeoJSON converte o objeto KML para GeoJSON
        geojson = toGeoJSON.kml(xmlDoc);
    } 
    else if (extension === '.gpx') {
        const domParser = new DOMParser();
        const xmlDoc = domParser.parseFromString(dataContent, 'text/xml');
        // toGeoJSON converte o GPX para GeoJSON
        geojson = toGeoJSON.gpx(xmlDoc);
    } 
    else if (extension === '.shp') {
        geojson = dataContent; // Já vem parseado pelo ShpJS
    } 
    else if (extension === '.csv') {
        // Parser de CSV PapaParse
        const parsed = Papa.parse(dataContent, { header: true, skipEmptyLines: true });
        if (parsed.errors.length > 0 && parsed.data.length === 0) {
            throw new Error(`Erro na leitura do CSV: ${parsed.errors[0].message}`);
        }
        
        // Mapeia colunas de Latitude e Longitude
        const sampleRow = parsed.data[0];
        let latCol = null;
        let lonCol = null;

        const latOptions = ['lat', 'latitude', 'y', 'lat_dec', 'coord_y'];
        const lonOptions = ['lon', 'lng', 'longitude', 'x', 'lon_dec', 'coord_x'];

        // Varre chaves do cabeçalho
        Object.keys(sampleRow).forEach(key => {
            const lowKey = key.toLowerCase().trim();
            if (latOptions.includes(lowKey)) latCol = key;
            if (lonOptions.includes(lowKey)) lonCol = key;
        });

        if (!latCol || !lonCol) {
            throw new Error('Não foi possível encontrar colunas de coordenadas no CSV (procure usar cabeçalhos como "lat", "lon", "latitude" ou "longitude").');
        }

        // Converte as linhas do CSV para feições de ponto GeoJSON
        const features = [];
        parsed.data.forEach((row, idx) => {
            const lat = parseFloat(row[latCol]);
            const lon = parseFloat(row[lonCol]);

            if (!isNaN(lat) && !isNaN(lon)) {
                // Cria as propriedades limpando latitude/longitude redundantes se quiser
                const props = { ...row };
                
                features.push({
                    type: 'Feature',
                    properties: props,
                    geometry: {
                        type: 'Point',
                        coordinates: [lon, lat]
                    },
                    id: idx
                });
            }
        });

        if (features.length === 0) {
            throw new Error('Nenhuma coordenada válida foi convertida do arquivo CSV.');
        }

        geojson = {
            type: 'FeatureCollection',
            features: features
        };
    }

    if (!geojson || !geojson.type) {
        throw new Error('Formato geoespacial inválido ou corrompido.');
    }

    // Adiciona a camada ao mapa
    addGeoJSONLayerToMap(geojson, baseName);
}

/**
 * 3.5. Integração da camada ao Leaflet e cálculo de atributos espaciais
 */
function addGeoJSONLayerToMap(geojson, layerName, customStyle = null) {
    const layerId = 'layer_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
    
    // Escolhe uma cor neon sequencial
    const color = appState.colorPalette[appState.colorIndex];
    appState.colorIndex = (appState.colorIndex + 1) % appState.colorPalette.length;

    // Estilo Padrão da Camada ou estilo customizado
    const defaultStyle = customStyle || {
        fillColor: color,
        color: '#ffffff',
        weight: 1.5,
        fillOpacity: 0.5,
        radius: 6 // Para pontos (círculos)
    };

    // Processa atributos espaciais extras usando Turf.js (Área, Perímetro, Comprimento)
    geojson.features.forEach((feature, index) => {
        // Adiciona identificador único para cada feição
        if (feature.id === undefined) feature.id = index;
        
        const geomType = feature.geometry.type;
        
        if (geomType.includes('Polygon')) {
            try {
                const area = turf.area(feature); // Retorna em m²
                feature.properties['Área Calculada (m²)'] = area.toFixed(2);
                feature.properties['Área (Hectares)'] = (area / 10000).toFixed(4);
            } catch (e) { console.warn("Erro ao calcular área da feição:", e); }
        } 
        else if (geomType.includes('LineString')) {
            try {
                const length = turf.length(feature, { units: 'meters' });
                feature.properties['Comprimento Calculado (m)'] = length.toFixed(2);
            } catch (e) { console.warn("Erro ao calcular comprimento da feição:", e); }
        }
    });

    // Cria a camada de dados no Leaflet
    const leafletLayer = L.geoJSON(geojson, {
        style: defaultStyle,
        pointToLayer: (feature, latlng) => {
            // Desenha pontos como círculos marcadores vetoriais altamente costumizáveis
            return L.circleMarker(latlng, defaultStyle);
        },
        onEachFeature: (feature, fLayer) => {
            // Cria um popup informativo em formato de tabela elegante
            const popupContent = buildPopupHTML(feature.properties, layerName, feature.id, layerId);
            fLayer.bindPopup(popupContent, { maxWidth: 320 });
            
            // Destaque visual temporário ao passar o mouse
            fLayer.on({
                mouseover: (e) => {
                    const el = e.target;
                    el.setStyle({
                        weight: defaultStyle.weight + 1.5,
                        color: varCssColor('--primary')
                    });
                },
                mouseout: (e) => {
                    const el = e.target;
                    // Restaura estilos da camada
                    const layerObj = appState.layers.get(layerId);
                    if (layerObj) {
                        el.setStyle(layerObj.style);
                    }
                }
            });
        }
    });

    // Adiciona ao mapa
    leafletLayer.addTo(appState.map);

    // Registra no estado
    const layerObject = {
        id: layerId,
        name: layerName,
        geojson: geojson,
        leafletLayer: leafletLayer,
        visible: true,
        style: defaultStyle
    };

    appState.layers.set(layerId, layerObject);
    appState.activeLayerId = layerId;

    // Atualiza controles visuais
    renderLayerList();
    renderAttributeTable(layerId);

    // Zoom para enquadrar a camada carregada
    try {
        appState.map.fitBounds(leafletLayer.getBounds(), { padding: [40, 40] });
    } catch (e) {
        // Caso de ponto único que pode falhar no bounds
        if (geojson.features.length > 0) {
            const coords = geojson.features[0].geometry.coordinates;
            appState.map.setView([coords[1], coords[0]], 14);
        }
    }
}

/**
 * Auxiliar para renderizar tabela HTML dentro dos popups
 */
function buildPopupHTML(properties, layerName, featureId, layerId) {
    let rowsHTML = '';
    
    // Lista atributos pulando alguns internos
    Object.keys(properties).forEach(key => {
        if (key.startsWith('_')) return; // ignora dados ocultos
        const label = propertyLabels[key] || key;
        const val = properties[key] !== null && properties[key] !== undefined ? properties[key] : 'N/A';
        rowsHTML += `
            <tr>
                <td class="key" title="${key}">${label}</td>
                <td class="value">${val}</td>
            </tr>
        `;
    });

    if (rowsHTML === '') {
        rowsHTML = `<tr><td colspan="2" class="value" style="text-align:center;">Nenhum atributo cadastrado.</td></tr>`;
    }

    return `
        <div class="popup-container">
            <div class="popup-header">
                <h3><i class="fa-solid fa-layer-group"></i> ${layerName}</h3>
            </div>
            <div class="popup-body">
                <table class="popup-table">
                    <tbody>
                        ${rowsHTML}
                    </tbody>
                </table>
            </div>
            <div class="popup-footer">
                <button class="popup-btn" onclick="zoomToFeatureById('${layerId}', ${featureId})">
                    <i class="fa-solid fa-eye"></i> Focar
                </button>
                <button class="popup-btn" style="color: var(--accent);" onclick="openStyleModal('${layerId}')">
                    <i class="fa-solid fa-palette"></i> Estilizar
                </button>
            </div>
        </div>
    `;
}

/**
 * 4. GERENCIADOR DE CAMADAS NA SIDEBAR
 */
function renderLayerList() {
    const container = document.getElementById('layer-list');
    container.innerHTML = '';

    if (appState.layers.size === 0) {
        container.innerHTML = '<div class="no-layers-placeholder">Nenhuma camada carregada</div>';
        document.getElementById('table-active-layer-name').innerText = 'Nenhuma Camada';
        return;
    }

    appState.layers.forEach((layerObj) => {
        const isActive = layerObj.id === appState.activeLayerId;
        const layerItem = document.createElement('div');
        layerItem.className = `layer-item ${isActive ? 'active' : ''}`;
        layerItem.dataset.id = layerObj.id;

        // Clique no item da camada define ela como ativa
        layerItem.addEventListener('click', (e) => {
            // Não ativa se clicar no checkbox, slider ou botões
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON' || e.target.closest('button')) return;
            setActiveLayer(layerObj.id);
        });

        // Detecta tipo da geometria para o ícone
        let geomIcon = 'fa-square';
        if (layerObj.geojson.features.length > 0) {
            const firstGeom = layerObj.geojson.features[0].geometry.type;
            if (firstGeom.includes('Point')) geomIcon = 'fa-circle-dot';
            else if (firstGeom.includes('Line')) geomIcon = 'fa-share-nodes';
            else geomIcon = 'fa-draw-polygon';
        }

        layerItem.innerHTML = `
            <div class="layer-item-header">
                <div class="layer-info-left">
                    <input type="checkbox" class="layer-visibility-checkbox" ${layerObj.visible ? 'checked' : ''} 
                        title="Alternar visibilidade">
                    <i class="fa-solid ${geomIcon}" style="color: ${layerObj.style.fillColor}; font-size: 13px;"></i>
                    <span class="layer-name" title="${layerObj.name}">${layerObj.name}</span>
                </div>
                <div class="layer-actions">
                    <button class="btn-layer-action" onclick="zoomToLayer('${layerObj.id}')" title="Aproximar da Camada">
                        <i class="fa-solid fa-expand"></i>
                    </button>
                    <button class="btn-layer-action" onclick="openStyleModal('${layerObj.id}')" title="Configurar Estilo">
                        <i class="fa-solid fa-palette"></i>
                    </button>
                    <button class="btn-layer-action delete" onclick="deleteLayer('${layerObj.id}')" title="Excluir Camada">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            </div>
            <div class="layer-control-sliders">
                <label>Opacidade:</label>
                <input type="range" class="opacity-slider" min="0" max="1" step="0.05" value="${layerObj.style.fillOpacity}">
            </div>
        `;

        // Evento Checkbox de Visibilidade
        const checkbox = layerItem.querySelector('.layer-visibility-checkbox');
        checkbox.addEventListener('change', (e) => {
            toggleLayerVisibility(layerObj.id, e.target.checked);
        });

        // Evento Slider de Opacidade
        const opSlider = layerItem.querySelector('.opacity-slider');
        opSlider.addEventListener('input', (e) => {
            adjustLayerOpacity(layerObj.id, parseFloat(e.target.value));
        });

        container.appendChild(layerItem);
    });
}

function setActiveLayer(layerId) {
    if (!appState.layers.has(layerId)) return;
    appState.activeLayerId = layerId;
    
    // Atualiza classes do visualizador lateral
    document.querySelectorAll('.layer-item').forEach(item => {
        if (item.dataset.id === layerId) item.classList.add('active');
        else item.classList.remove('active');
    });

    const name = appState.layers.get(layerId).name;
    document.getElementById('table-active-layer-name').innerText = name;

    renderAttributeTable(layerId);
}

function toggleLayerVisibility(layerId, isVisible) {
    const layerObj = appState.layers.get(layerId);
    if (!layerObj) return;

    layerObj.visible = isVisible;
    if (isVisible) {
        appState.map.addLayer(layerObj.leafletLayer);
    } else {
        appState.map.removeLayer(layerObj.leafletLayer);
    }
}

function adjustLayerOpacity(layerId, value) {
    const layerObj = appState.layers.get(layerId);
    if (!layerObj) return;

    layerObj.style.fillOpacity = value;
    layerObj.style.opacity = Math.min(value + 0.3, 1.0); // Borda ligeiramente mais visível que preenchimento

    layerObj.leafletLayer.setStyle({
        fillOpacity: layerObj.style.fillOpacity,
        opacity: layerObj.style.opacity
    });
}

function zoomToLayer(layerId) {
    const layerObj = appState.layers.get(layerId);
    if (!layerObj) return;

    // Garante que a camada está ligada
    if (!layerObj.visible) {
        layerObj.visible = true;
        appState.map.addLayer(layerObj.leafletLayer);
        renderLayerList();
    }

    try {
        appState.map.fitBounds(layerObj.leafletLayer.getBounds(), { padding: [30, 30] });
    } catch (e) {
        // Camadas de ponto único
        const geojson = layerObj.geojson;
        if (geojson.features.length > 0) {
            const coords = geojson.features[0].geometry.coordinates;
            appState.map.setView([coords[1], coords[0]], 15);
        }
    }
}

function deleteLayer(layerId) {
    const layerObj = appState.layers.get(layerId);
    if (!layerObj) return;

    if (confirm(`Deseja mesmo excluir a camada "${layerObj.name}"?`)) {
        appState.map.removeLayer(layerObj.leafletLayer);
        appState.layers.delete(layerId);

        // Se a camada deletada era a ativa, escolhe outra
        if (appState.activeLayerId === layerId) {
            appState.activeLayerId = appState.layers.size > 0 ? appState.layers.keys().next().value : null;
        }

        renderLayerList();
        if (appState.activeLayerId) {
            setActiveLayer(appState.activeLayerId);
        } else {
            clearAttributeTable();
        }
    }
}

/**
 * 5. MODAL DE ESTILOS DA CAMADA
 */
window.openStyleModal = function(layerId) {
    const layerObj = appState.layers.get(layerId);
    if (!layerObj) return;

    document.getElementById('style-layer-id').value = layerId;
    document.getElementById('style-modal-layer-name').innerText = layerObj.name;

    // Carrega valores vigentes da camada para os campos do modal
    const fillCol = document.getElementById('style-fill-color');
    const fillColHex = document.getElementById('style-fill-color-hex');
    fillCol.value = layerObj.style.fillColor;
    fillColHex.value = layerObj.style.fillColor;

    const strokeCol = document.getElementById('style-stroke-color');
    const strokeColHex = document.getElementById('style-stroke-color-hex');
    strokeCol.value = layerObj.style.color;
    strokeColHex.value = layerObj.style.color;

    const fillOp = document.getElementById('style-fill-opacity');
    const fillOpVal = document.getElementById('val-fill-opacity');
    fillOp.value = layerObj.style.fillOpacity;
    fillOpVal.innerText = `${Math.round(layerObj.style.fillOpacity * 100)}%`;

    const strokeWt = document.getElementById('style-stroke-weight');
    const strokeWtVal = document.getElementById('val-stroke-weight');
    strokeWt.value = layerObj.style.weight;
    strokeWtVal.innerText = `${layerObj.style.weight}px`;

    // Se a camada possui pontos, exibe controle de tamanho do círculo
    const ptRadGroup = document.querySelector('.point-styling-group');
    let hasPoints = false;
    if (layerObj.geojson.features.length > 0) {
        const type = layerObj.geojson.features[0].geometry.type;
        if (type.includes('Point')) hasPoints = true;
    }

    if (hasPoints) {
        ptRadGroup.style.display = 'block';
        const ptRad = document.getElementById('style-point-radius');
        const ptRadVal = document.getElementById('val-point-radius');
        ptRad.value = layerObj.style.radius || 6;
        ptRadVal.innerText = `${ptRad.value}px`;
    } else {
        ptRadGroup.style.display = 'none';
    }

    document.getElementById('style-modal').style.display = 'flex';
};

function applyLayerStyleFromModal() {
    const layerId = document.getElementById('style-layer-id').value;
    const layerObj = appState.layers.get(layerId);
    if (!layerObj) return;

    // Lê novos estilos
    const fillColor = document.getElementById('style-fill-color').value;
    const strokeColor = document.getElementById('style-stroke-color').value;
    const fillOpacity = parseFloat(document.getElementById('style-fill-opacity').value);
    const weight = parseInt(document.getElementById('style-stroke-weight').value);
    
    const newStyle = {
        fillColor: fillColor,
        color: strokeColor,
        fillOpacity: fillOpacity,
        opacity: Math.min(fillOpacity + 0.3, 1.0),
        weight: weight
    };

    let hasPoints = false;
    if (layerObj.geojson.features.length > 0) {
        const type = layerObj.geojson.features[0].geometry.type;
        if (type.includes('Point')) hasPoints = true;
    }

    if (hasPoints) {
        const radius = parseInt(document.getElementById('style-point-radius').value);
        newStyle.radius = radius;
    }

    // Atualiza estado e aplica no Leaflet
    layerObj.style = newStyle;

    if (hasPoints) {
        // Para pontos desenhados como CircleMarkers, precisamos aplicar a cada um
        layerObj.leafletLayer.eachLayer(layer => {
            if (layer.setRadius) {
                layer.setRadius(newStyle.radius);
            }
            layer.setStyle(newStyle);
        });
    } else {
        layerObj.leafletLayer.setStyle(newStyle);
    }

    // Força atualização da legenda rápida na barra lateral
    renderLayerList();

    // Fecha modal
    document.getElementById('style-modal').style.display = 'none';
}

/**
 * 6. FERRAMENTAS DE DESENHO E MEDIÇÃO
 */
function setupDrawingTools() {
    // Configura botões de desenho na barra lateral
    const btnPoint = document.getElementById('tool-draw-point');
    const btnLine = document.getElementById('tool-draw-polyline');
    const btnPoly = document.getElementById('tool-draw-polygon');
    const btnClear = document.getElementById('tool-clear-draw');
    const btnExport = document.getElementById('btn-export-drawings');

    // Mapeamento de Handlers do Leaflet Draw
    btnPoint.addEventListener('click', () => toggleDrawMode('marker', btnPoint));
    btnLine.addEventListener('click', () => toggleDrawMode('polyline', btnLine));
    btnPoly.addEventListener('click', () => toggleDrawMode('polygon', btnPoly));

    btnClear.addEventListener('click', () => {
        if (appState.drawItems.getLayers().length === 0) return;
        if (confirm("Limpar todos os desenhos e medições feitas no mapa?")) {
            appState.drawItems.clearLayers();
            document.getElementById('measurement-results').style.display = 'none';
        }
    });

    btnExport.addEventListener('click', () => {
        const features = appState.drawItems.toGeoJSON();
        if (features.features.length === 0) {
            alert("Desenhe alguma forma geométrica antes de exportar.");
            return;
        }

        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(features, null, 2));
        const downloadAnchor = document.createElement('a');
        downloadAnchor.setAttribute("href", dataStr);
        downloadAnchor.setAttribute("download", `desenhos_webgis_${Date.now()}.geojson`);
        document.body.appendChild(downloadAnchor);
        downloadAnchor.click();
        downloadAnchor.remove();
    });

    // Escuta evento de criação do Leaflet Draw
    appState.map.on(L.Draw.Event.CREATED, (e) => {
        const layer = e.layer;
        
        // Atribui propriedades estéticas padrões de desenho em azul neon brilhante
        layer.setStyle ? layer.setStyle({
            color: '#00e5ff',
            fillColor: '#00e5ff',
            fillOpacity: 0.35,
            weight: 3
        }) : null;

        appState.drawItems.addLayer(layer);

        // Desativa estilo de botão ativo na barra lateral
        deactivateDrawingButtons();

        // Realiza cálculo de medição baseado na geometria
        const geojson = layer.toGeoJSON();
        const type = geojson.geometry.type;
        const detailsContainer = document.getElementById('measurement-details');
        const box = document.getElementById('measurement-results');

        box.style.display = 'block';

        if (type === 'Point') {
            const coords = geojson.geometry.coordinates;
            detailsContainer.innerHTML = `
                <div style="color:var(--primary); font-weight:600;"><i class="fa-solid fa-location-pin"></i> Ponto Criado:</div>
                <div>Lat: ${coords[1].toFixed(6)}</div>
                <div>Lon: ${coords[0].toFixed(6)}</div>
            `;
        } 
        else if (type === 'LineString') {
            const len = turf.length(geojson, { units: 'meters' });
            detailsContainer.innerHTML = `
                <div style="color:var(--primary); font-weight:600;"><i class="fa-solid fa-route"></i> Distância Medida:</div>
                <div style="font-size:14px; font-weight:700;">${len.toFixed(2)} metros</div>
                <div style="color:var(--text-muted);">${(len/1000).toFixed(4)} km</div>
            `;
        } 
        else if (type === 'Polygon') {
            const area = turf.area(geojson);
            const perimeter = turf.length(turf.polygonToLine(geojson), { units: 'meters' });
            
            detailsContainer.innerHTML = `
                <div style="color:var(--primary); font-weight:600;"><i class="fa-solid fa-draw-polygon"></i> Área e Perímetro:</div>
                <div style="font-size:14px; font-weight:700; margin-bottom: 4px;">Área: ${area.toFixed(2)} m²</div>
                <div style="color:var(--text-muted); font-size:11px;">${(area/10000).toFixed(4)} Hectares</div>
                <div style="color:var(--text-muted); font-size:11px;">${(area/1000000).toFixed(4)} km²</div>
                <hr style="border:none; border-top: 1px solid rgba(255,255,255,0.05); margin: 6px 0;">
                <div style="font-size:12px;">Perímetro: ${perimeter.toFixed(2)} m</div>
            `;
        }
    });

    // Escuta cancelamento de desenho para restaurar botões
    appState.map.on('draw:drawstop', deactivateDrawingButtons);
}

function toggleDrawMode(type, buttonEl) {
    // Se o handler selecionado já está rodando, cancela
    if (appState.activeDrawHandler) {
        appState.activeDrawHandler.disable();
        deactivateDrawingButtons();
        if (appState.activeDrawHandler._type === type) {
            appState.activeDrawHandler = null;
            return;
        }
    }

    // Ativa botão
    buttonEl.classList.add('active');

    // Inicializa o respectivo Handler de Desenho do Leaflet
    let handler;
    if (type === 'marker') {
        handler = new L.Draw.Marker(appState.map);
    } else if (type === 'polyline') {
        handler = new L.Draw.Polyline(appState.map, {
            shapeOptions: { color: '#00e5ff', weight: 3 }
        });
    } else if (type === 'polygon') {
        handler = new L.Draw.Polygon(appState.map, {
            shapeOptions: { color: '#00e5ff', weight: 3, fillColor: '#00e5ff', fillOpacity: 0.3 }
        });
    }

    handler._type = type;
    appState.activeDrawHandler = handler;
    handler.enable();
}

function deactivateDrawingButtons() {
    document.querySelectorAll('.btn-tool').forEach(btn => btn.classList.remove('active'));
    appState.activeDrawHandler = null;
}

/**
 * 7. TABELA DE ATRIBUTOS INTERATIVA
 */
function renderAttributeTable(layerId) {
    const tableElement = document.getElementById('attribute-table');
    const tableHeader = tableElement.querySelector('thead');
    const tableBody = tableElement.querySelector('tbody');

    const layerObj = appState.layers.get(layerId);
    if (!layerObj || layerObj.geojson.features.length === 0) {
        clearAttributeTable();
        return;
    }

    const geojson = layerObj.geojson;
    
    // Coleta todas as chaves (colunas) de propriedades disponíveis nas feições
    const headersSet = new Set();
    geojson.features.forEach(f => {
        Object.keys(f.properties).forEach(key => headersSet.add(key));
    });
    const headers = Array.from(headersSet);

    // Monta Cabeçalho HTML
    let headerHTML = '<tr>';
    // Coluna vazia para indicador visual de seleção
    headerHTML += '<th style="width: 40px;"></th>';
    headers.forEach(h => {
        const label = propertyLabels[h] || h;
        headerHTML += `<th>${label}</th>`;
    });
    headerHTML += '</tr>';
    tableHeader.innerHTML = headerHTML;

    // Monta Linhas HTML
    let bodyHTML = '';
    geojson.features.forEach((feature) => {
        const fId = feature.id;
        bodyHTML += `<tr data-feature-id="${fId}" onclick="handleTableRowClick('${layerId}', ${fId}, this)">`;
        
        // Indicador visual
        bodyHTML += `<td style="text-align: center;"><i class="fa-solid fa-circle-play select-indicator" style="opacity: 0.3;"></i></td>`;
        
        headers.forEach(h => {
            const val = feature.properties[h] !== null && feature.properties[h] !== undefined ? feature.properties[h] : '';
            bodyHTML += `<td title="${val}">${val}</td>`;
        });
        
        bodyHTML += '</tr>';
    });
    
    tableBody.innerHTML = bodyHTML;

    // Garante que a aba inferior expanda automaticamente um pouco ao carregar a primeira camada
    const tablePanel = document.getElementById('attribute-table-panel');
    if (tablePanel.classList.contains('collapsed')) {
        // Podemos expandir se desejado, ou deixar para o usuário abrir.
    }
}

function clearAttributeTable() {
    document.getElementById('attribute-table').querySelector('thead').innerHTML = '<tr><th>Sem dados ativos</th></tr>';
    document.getElementById('attribute-table').querySelector('tbody').innerHTML = '<tr><td>Nenhum arquivo ou feição carregada no momento.</td></tr>';
    document.getElementById('table-active-layer-name').innerText = 'Nenhuma Camada';
}

// Clique na linha da tabela foca a feição no mapa
window.handleTableRowClick = function(layerId, featureId, rowEl) {
    // Remove seleção das outras linhas
    document.querySelectorAll('#attribute-table tbody tr').forEach(tr => tr.classList.remove('selected'));
    
    // Seleciona a linha atual
    rowEl.classList.add('selected');

    // Executa Zoom & Popup
    zoomToFeatureById(layerId, featureId);
};

window.zoomToFeatureById = function(layerId, featureId) {
    const layerObj = appState.layers.get(layerId);
    if (!layerObj) return;

    // Procura o objeto de feição interno do Leaflet
    let targetLayer = null;
    layerObj.leafletLayer.eachLayer((lay) => {
        if (lay.feature && lay.feature.id === featureId) {
            targetLayer = lay;
        }
    });

    if (targetLayer) {
        // Abre o popup correspondente
        setTimeout(() => {
            targetLayer.openPopup();
        }, 150);

        // Ajusta foco geográfico
        if (targetLayer.getBounds) {
            appState.map.fitBounds(targetLayer.getBounds(), { padding: [100, 100], maxZoom: 16 });
        } else if (targetLayer.getLatLng) {
            appState.map.setView(targetLayer.getLatLng(), 16);
        }
    }
};

function zoomToSelectedTableFeatures() {
    const selectedRow = document.querySelector('#attribute-table tbody tr.selected');
    if (!selectedRow) {
        alert("Por favor, selecione primeiro uma feição clicando em uma linha da tabela abaixo.");
        return;
    }
    const fId = parseInt(selectedRow.dataset.featureId);
    zoomToFeatureById(appState.activeLayerId, fId);
}

function filterAttributeTable() {
    const query = document.getElementById('table-search-input').value.toLowerCase();
    const rows = document.querySelectorAll('#attribute-table tbody tr');

    rows.forEach(row => {
        const cells = Array.from(row.cells).slice(1); // ignora o primeiro cell do play icon
        const matches = cells.some(cell => cell.innerText.toLowerCase().includes(query));
        if (matches) {
            row.style.display = '';
        } else {
            row.style.display = 'none';
        }
    });
}

function exportActiveLayerToCSV() {
    const layerObj = appState.layers.get(appState.activeLayerId);
    if (!layerObj) return;

    const geojson = layerObj.geojson;
    
    // Coleta cabeçalhos
    const headersSet = new Set();
    geojson.features.forEach(f => {
        Object.keys(f.properties).forEach(key => headersSet.add(key));
    });
    const headers = Array.from(headersSet);

    if (headers.length === 0) {
        alert("Essa camada não possui atributos tabulares para exportar.");
        return;
    }

    // Gera o conteúdo CSV
    let csvContent = headers.join(',') + '\n';
    
    geojson.features.forEach(f => {
        const row = headers.map(h => {
            let val = f.properties[h] !== null && f.properties[h] !== undefined ? f.properties[h] : '';
            // Escape de aspas duplas no CSV
            val = typeof val === 'string' ? `"${val.replace(/"/g, '""')}"` : val;
            return val;
        });
        csvContent += row.join(',') + '\n';
    });

    // Download do arquivo CSV
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `tabela_${layerObj.name}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

/**
 * 8. ANÁLISE ESPACIAL AVANÇADA (TURF.JS GEOPROCESSING)
 */
function runSpatialBuffer() {
    const activeLayer = appState.layers.get(appState.activeLayerId);
    if (!activeLayer) {
        alert("Selecione primeiro uma camada ativa no painel de camadas.");
        return;
    }

    const dist = parseFloat(document.getElementById('buffer-distance').value);
    const unit = document.getElementById('buffer-unit').value;

    if (isNaN(dist) || dist <= 0) {
        alert("Insira um raio de buffer numérico maior que zero.");
        return;
    }

    try {
        const geojson = activeLayer.geojson;
        // turf.buffer faz o processamento da zona de amortecimento
        const bufferGeojson = turf.buffer(geojson, dist, { units: unit });
        
        const labelUnit = unit === 'meters' ? 'm' : 'km';
        addGeoJSONLayerToMap(bufferGeojson, `Buffer (${dist}${labelUnit}) - ${activeLayer.name}`);
        
        // Switch para aba de camadas
        setActiveLayer(appState.activeLayerId);
    } catch (e) {
        console.error("Falha ao calcular buffer:", e);
        alert(`Ocorreu um erro no cálculo de Buffer: ${e.message}`);
    }
}

function runSpatialCentroid() {
    const activeLayer = appState.layers.get(appState.activeLayerId);
    if (!activeLayer) {
        alert("Selecione primeiro uma camada ativa no painel de camadas.");
        return;
    }

    try {
        const centroids = [];
        activeLayer.geojson.features.forEach((feature) => {
            // Calcula o ponto centróide médio
            const cPoint = turf.centroid(feature);
            // Herda propriedades originais
            cPoint.properties = { ...feature.properties };
            cPoint.properties['Calculado'] = 'Centróide';
            centroids.push(cPoint);
        });

        const centroidCollection = {
            type: 'FeatureCollection',
            features: centroids
        };

        addGeoJSONLayerToMap(centroidCollection, `Centróides - ${activeLayer.name}`);
    } catch (e) {
        console.error("Falha ao calcular centróides:", e);
        alert(`Erro de cálculo: ${e.message}`);
    }
}

function runSpatialBBox() {
    const activeLayer = appState.layers.get(appState.activeLayerId);
    if (!activeLayer) {
        alert("Selecione primeiro uma camada ativa.");
        return;
    }

    try {
        // Encontra a caixa limite do Turf
        const bbox = turf.bbox(activeLayer.geojson);
        // Converte o array bbox para polígono
        const bboxPolygon = turf.bboxPolygon(bbox);
        bboxPolygon.properties = {
            'Min X (Lon)': bbox[0].toFixed(6),
            'Min Y (Lat)': bbox[1].toFixed(6),
            'Max X (Lon)': bbox[2].toFixed(6),
            'Max Y (Lat)': bbox[3].toFixed(6)
        };

        addGeoJSONLayerToMap(bboxPolygon, `BBox (Envoltória) - ${activeLayer.name}`);
    } catch (e) {
        console.error("Erro ao gerar envoltória:", e);
        alert(`Falha no geoprocessamento: ${e.message}`);
    }
}

/**
 * 9. DASHBOARD E GRÁFICOS ESTATÍSTICOS (CHART.JS)
 */
function populateDashboardSelectors() {
    const layerSelect = document.getElementById('chart-layer-select');
    layerSelect.innerHTML = '<option value="">-- Escolha uma camada --</option>';

    appState.layers.forEach((layerObj) => {
        layerSelect.innerHTML += `<option value="${layerObj.id}">${layerObj.name}</option>`;
    });

    // Se já houver camada ativa, pré-seleciona ela
    if (appState.activeLayerId) {
        layerSelect.value = appState.activeLayerId;
        handleDashboardLayerChange();
    }
}

function handleDashboardLayerChange() {
    const layerSelect = document.getElementById('chart-layer-select');
    const attrSelect = document.getElementById('chart-attribute-select');
    const btnGen = document.getElementById('btn-generate-chart');

    const layerId = layerSelect.value;
    attrSelect.innerHTML = '<option value="">-- Escolha um atributo --</option>';

    if (!layerId || !appState.layers.has(layerId)) {
        attrSelect.disabled = true;
        btnGen.disabled = true;
        return;
    }

    const layerObj = appState.layers.get(layerId);
    
    // Varre todas as colunas
    const headersSet = new Set();
    layerObj.geojson.features.forEach(f => {
        Object.keys(f.properties).forEach(key => headersSet.add(key));
    });

    if (headersSet.size === 0) {
        alert("Esta camada não possui atributos válidos para gerar gráficos.");
        attrSelect.disabled = true;
        btnGen.disabled = true;
        return;
    }

    headersSet.forEach(h => {
        attrSelect.innerHTML += `<option value="${h}">${h}</option>`;
    });

    attrSelect.disabled = false;
    btnGen.disabled = false;
}

function generateAnalyticsChart() {
    const layerId = document.getElementById('chart-layer-select').value;
    const attrName = document.getElementById('chart-attribute-select').value;
    const chartType = document.getElementById('chart-type-select').value;

    const layerObj = appState.layers.get(layerId);
    if (!layerObj || !attrName) return;

    // Destrói gráfico antigo se houver
    if (appState.analyticsChart) {
        appState.analyticsChart.destroy();
    }

    const values = layerObj.geojson.features.map(f => f.properties[attrName]);

    // Agrupa dados se forem Strings ou Numéricos
    const dataDistribution = {};
    let isNumeric = true;

    values.forEach(v => {
        let cleanVal = v !== null && v !== undefined ? v : 'N/A';
        // Se for string que representa número, converte
        if (typeof cleanVal === 'string' && !isNaN(cleanVal) && cleanVal.trim() !== '') {
            cleanVal = parseFloat(cleanVal);
        } else if (typeof cleanVal !== 'number') {
            isNumeric = false;
        }

        dataDistribution[cleanVal] = (dataDistribution[cleanVal] || 0) + 1;
    });

    let labels = [];
    let counts = [];

    // Lógica inteligente de agrupamento e ordenação
    if (isNumeric) {
        // Ordena chaves numéricas
        const sortedKeys = Object.keys(dataDistribution).map(Number).sort((a,b) => a - b);
        labels = sortedKeys.map(String);
        counts = sortedKeys.map(k => dataDistribution[k]);
    } else {
        // Categorias de strings ordenadas pela frequência
        const sortedCategories = Object.keys(dataDistribution).sort((a,b) => dataDistribution[b] - dataDistribution[a]);
        labels = sortedCategories;
        counts = sortedCategories.map(k => dataDistribution[k]);
    }

    // Limita categorias muito extensas a 15 itens principais para evitar poluição visual
    if (labels.length > 15) {
        const topLabels = labels.slice(0, 14);
        const otherCount = counts.slice(14).reduce((a,b) => a + b, 0);
        
        labels = [...topLabels, 'Outros'];
        counts = [...counts.slice(0, 14), otherCount];
    }

    // Configuração de cores neon para o Chart.js
    const borderColors = appState.colorPalette.slice(0, labels.length);
    const bgColors = borderColors.map(c => c + '33'); // Adiciona transparência de 20% para o fill

    const ctx = document.getElementById('analytics-chart').getContext('2d');
    
    // Alterna visualizadores da UI
    document.getElementById('chart-placeholder').style.display = 'none';
    document.getElementById('chart-canvas-container').style.display = 'block';

    appState.analyticsChart = new Chart(ctx, {
        type: chartType,
        data: {
            labels: labels,
            datasets: [{
                label: `Frequência de registros por ${attrName}`,
                data: counts,
                backgroundColor: chartType === 'line' ? '#00e5ff22' : bgColors,
                borderColor: chartType === 'line' ? '#00e5ff' : borderColors,
                borderWidth: 2,
                fill: chartType === 'line',
                tension: 0.15
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: ['pie', 'doughnut'].includes(chartType),
                    labels: { color: '#94a3b8', font: { family: 'Inter' } }
                }
            },
            scales: ['pie', 'doughnut'].includes(chartType) ? {} : {
                x: {
                    ticks: { color: '#94a3b8', font: { family: 'Inter', size: 10 } },
                    grid: { color: 'rgba(255,255,255,0.03)' }
                },
                y: {
                    ticks: { color: '#94a3b8', font: { family: 'Inter' } },
                    grid: { color: 'rgba(255,255,255,0.03)' }
                }
            }
        }
    });
}

/**
 * 10. BUSCA DE ENDEREÇOS E COORDENADAS (GEOCODIFICAÇÃO NOMINATIM)
 */
function executeAddressSearch() {
    const query = document.getElementById('search-address').value.trim();
    if (query === '') return;

    const dropdown = document.getElementById('search-results');
    dropdown.innerHTML = '<div class="search-result-item">Buscando local...</div>';
    dropdown.style.display = 'block';

    // Suporta digitação direta de coordenadas "lat, lon"
    const coordMatch = query.match(/^[-+]?([1-8]?\d(\.\d+)?|90(\.0+)?)\s*,\s*[-+]?(180(\.0+)?|((1[0-7]\d)|([1-9]?\d))(\.\d+)?)$/);
    
    if (coordMatch) {
        const parts = query.split(',');
        const lat = parseFloat(parts[0]);
        const lon = parseFloat(parts[1]);
        
        dropdown.style.display = 'none';
        
        // Plota e centraliza nas coordenadas
        plotGeocodeMarker(lat, lon, `Coordenada: ${lat.toFixed(6)}, ${lon.toFixed(6)}`);
        return;
    }

    // Consulta API pública de Geocodificação gratuita do Nominatim
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5`;

    fetch(url)
        .then(response => response.json())
        .then(data => {
            dropdown.innerHTML = '';
            if (data.length === 0) {
                dropdown.innerHTML = '<div class="search-result-item">Nenhum resultado encontrado.</div>';
                return;
            }

            data.forEach(item => {
                const itemEl = document.createElement('div');
                itemEl.className = 'search-result-item';
                itemEl.innerText = item.display_name;
                
                itemEl.addEventListener('click', () => {
                    dropdown.style.display = 'none';
                    const lat = parseFloat(item.lat);
                    const lon = parseFloat(item.lon);
                    plotGeocodeMarker(lat, lon, item.display_name);
                });
                
                dropdown.appendChild(itemEl);
            });
        })
        .catch(err => {
            console.error("Erro na busca de endereços Nominatim:", err);
            dropdown.innerHTML = '<div class="search-result-item">Erro ao conectar à API de mapas.</div>';
        });
}

let activeSearchMarker = null;
function plotGeocodeMarker(lat, lon, displayName) {
    if (activeSearchMarker) {
        appState.map.removeLayer(activeSearchMarker);
    }

    // Ícone moderno de alvo brilhante
    const targetIcon = L.divIcon({
        html: `<div style="
            width: 20px; 
            height: 20px; 
            background: #10b981; 
            border: 3px solid #ffffff; 
            border-radius: 50%;
            box-shadow: 0 0 15px #10b981;"></div>`,
        className: 'custom-geocode-icon',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
    });

    activeSearchMarker = L.marker([lat, lon], { icon: targetIcon }).addTo(appState.map);
    
    // Vincula Popup
    activeSearchMarker.bindPopup(`
        <div style="padding: 10px; font-family:'Inter', sans-serif;">
            <h4 style="color:var(--accent); font-weight:600; margin-bottom:5px;"><i class="fa-solid fa-map-location-dot"></i> Local Encontrado</h4>
            <p style="font-size:11px; line-height:1.4; color:var(--text-muted);">${displayName}</p>
        </div>
    `).openPopup();

    appState.map.setView([lat, lon], 15);
}

// Oculta dropdown se clicar fora da barra de busca
window.addEventListener('click', (e) => {
    if (!e.target.closest('.search-bar-container')) {
        document.getElementById('search-results').style.display = 'none';
    }
});

/**
 * 11. AUXILIARES E CONTROLES GERAIS
 */
function showScreen(screenId) {
    const welcome = document.getElementById('welcome-screen');
    const app = document.getElementById('app-container');

    if (screenId === 'welcome-screen') {
        welcome.style.display = 'flex';
        app.style.display = 'none';
    } else {
        welcome.style.display = 'none';
        app.style.display = 'flex';
    }
}

function varCssColor(varName) {
    return getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
}

/**
 * 12. AUTO-LOADER, TOAST NOTIFICATION AND DEDICATED CAR DASHBOARD HELPERS
 */

function autoLoadProjectLayers() {
    let ipanguacuLoaded = false;
    let carIpanLoaded = false;

    // 1. Tenta carregar o Limite de Ipanguaçu
    fetch('ipanguacu.geojson')
        .then(response => {
            if (!response.ok) throw new Error('Falha ao buscar ipanguacu.geojson');
            return response.json();
        })
        .then(geojson => {
            const municipalStyle = {
                fillColor: '#3b82f6',
                color: '#94a3b8',
                weight: 2.5,
                fillOpacity: 0.05,
                dashArray: '6, 6'
            };
            addGeoJSONLayerToMap(geojson, 'Limite Municipal (Ipanguaçu)', municipalStyle);
            ipanguacuLoaded = true;
            checkAllLoaded();
        })
        .catch(err => {
            console.warn('Erro ao carregar ipanguacu.geojson automaticamente:', err);
            showCORSWarning();
        });

    // 2. Tenta carregar o CAR Ipanguaçu
    fetch('CAR_IPAN.geojson')
        .then(response => {
            if (!response.ok) throw new Error('Falha ao buscar CAR_IPAN.geojson');
            return response.json();
        })
        .then(geojson => {
            const carStyle = {
                fillColor: '#10b981',
                color: '#ffffff',
                weight: 1.2,
                fillOpacity: 0.55
            };
            addGeoJSONLayerToMap(geojson, 'Cadastro Ambiental Rural (CAR_IPAN)', carStyle);
            carIpanLoaded = true;
            checkAllLoaded();
        })
        .catch(err => {
            console.warn('Erro ao carregar CAR_IPAN.geojson automaticamente:', err);
            showCORSWarning();
        });

    function checkAllLoaded() {
        if (ipanguacuLoaded && carIpanLoaded) {
            // Foca e ativa a camada principal do CAR
            const carLayer = Array.from(appState.layers.values()).find(l => l.name.includes('CAR_IPAN'));
            if (carLayer) {
                setActiveLayer(carLayer.id);
                zoomToLayer(carLayer.id);
            }
        }
    }
}

let corsWarningShown = false;
function showCORSWarning() {
    if (corsWarningShown) return;
    corsWarningShown = true;
    
    const message = `
        <strong>Dica Importante:</strong> O navegador bloqueou a leitura automática das camadas locais por restrições de segurança (CORS) ao abrir arquivos <code>file://</code>.<br>
        <span style="display:block; margin-top:5px;">
            Para visualizar o geoportal completo com os dados carregados automaticamente:
            <ul style="margin-left: 15px; margin-top: 3px;">
                <li>Clique no botão <strong>"+"</strong> na barra lateral esquerda ("Gerenciador de Camadas").</li>
                <li>Selecione <strong>"Carregar Pasta"</strong> e aponte para a pasta deste geoportal ou arraste os arquivos <code>ipanguacu.geojson</code> e <code>CAR_IPAN.geojson</code>.</li>
            </ul>
        </span>
    `;
    showToast(message, 'warning', 15000);
}

function showToast(message, type = 'info', duration = 6000) {
    const oldToast = document.querySelector('.toast-container');
    if (oldToast) oldToast.remove();

    const toast = document.createElement('div');
    toast.className = `toast-container toast-${type}`;
    
    let icon = 'fa-info-circle';
    if (type === 'warning') icon = 'fa-triangle-exclamation';
    if (type === 'success') icon = 'fa-circle-check';
    if (type === 'error') icon = 'fa-circle-xmark';

    toast.innerHTML = `
        <div class="toast-icon" style="font-size: 20px; color: ${type === 'warning' ? '#f97316' : '#00e5ff'};">
            <i class="fa-solid ${icon}"></i>
        </div>
        <div class="toast-content">${message}</div>
        <button class="toast-close"><i class="fa-solid fa-xmark"></i></button>
    `;

    document.body.appendChild(toast);

    setTimeout(() => {
        toast.classList.add('show');
    }, 100);

    const closeBtn = toast.querySelector('.toast-close');
    closeBtn.addEventListener('click', () => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 400);
    });

    if (duration > 0) {
        setTimeout(() => {
            if (toast.parentNode) {
                toast.classList.remove('show');
                setTimeout(() => toast.remove(), 400);
            }
        }, duration);
    }
}

function checkIsCARLayer(layerObj) {
    if (!layerObj || !layerObj.geojson || layerObj.geojson.features.length === 0) return false;
    const props = layerObj.geojson.features[0].properties;
    return props.hasOwnProperty('cod_imovel') && props.hasOwnProperty('mod_fiscal');
}

function isAnalyzed(desCondic) {
    if (!desCondic) return false;
    const normalized = desCondic.toLowerCase().trim();
    if (normalized.includes('aguardando analise') || normalized.includes('aguardando análise')) {
        return false;
    }
    if (normalized.includes('analisado') || normalized.includes('analisada')) {
        return true;
    }
    return false;
}

function generateCARDashboardStats(layerObj) {
    const features = layerObj.geojson.features;
    const totalCount = features.length;
    
    let totalArea = 0;
    let totalMF = 0;
    let analyzedCount = 0;
    let awaitingCount = 0;
    
    let minifundioCount = 0;
    let pequenoCount = 0;
    let medioCount = 0;
    let grandeCount = 0;
    
    let analyzedArea = 0;
    let awaitingArea = 0;
    
    features.forEach(f => {
        const area = parseFloat(f.properties.num_area) || 0;
        const mf = parseFloat(f.properties.mod_fiscal) || 0;
        const status = f.properties.des_condic || '';
        
        totalArea += area;
        totalMF += mf;
        
        if (isAnalyzed(status)) {
            analyzedCount++;
            analyzedArea += area;
        } else {
            awaitingCount++;
            awaitingArea += area;
        }
        
        if (mf < 1) {
            minifundioCount++;
        } else if (mf >= 1 && mf < 4) {
            pequenoCount++;
        } else if (mf >= 4 && mf < 15) {
            medioCount++;
        } else {
            grandeCount++;
        }
    });
    
    const avgMF = totalCount > 0 ? (totalMF / totalCount) : 0;
    const analyzedPct = totalCount > 0 ? (analyzedCount / totalCount * 100) : 0;
    
    document.getElementById('car-stat-total').innerText = totalCount.toLocaleString('pt-BR');
    document.getElementById('car-stat-area').innerText = totalArea.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' ha';
    document.getElementById('car-stat-mf').innerText = avgMF.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + ' MF';
    document.getElementById('car-stat-analyzed').innerText = analyzedPct.toFixed(1) + '%';
    
    if (appState.carCharts.status) appState.carCharts.status.destroy();
    if (appState.carCharts.mfClass) appState.carCharts.mfClass.destroy();
    if (appState.carCharts.areaStatus) appState.carCharts.areaStatus.destroy();
    
    const themeColors = {
        primary: '#00e5ff',
        accent: '#10b981',
        warning: '#f97316',
        purple: '#a855f7',
        textMuted: '#94a3b8'
    };
    
    // Gráfico 1: Status de Análise (Doughnut)
    const ctxStatus = document.getElementById('car-chart-status').getContext('2d');
    appState.carCharts.status = new Chart(ctxStatus, {
        type: 'doughnut',
        data: {
            labels: ['Analisados', 'Aguardando Análise'],
            datasets: [{
                data: [analyzedCount, awaitingCount],
                backgroundColor: [themeColors.accent + '33', themeColors.warning + '33'],
                borderColor: [themeColors.accent, themeColors.warning],
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { color: themeColors.textMuted, font: { family: 'Inter', size: 10 } }
                }
            }
        }
    });
    
    // Gráfico 2: Módulos Fiscais (Bar)
    const ctxMfClass = document.getElementById('car-chart-mf-class').getContext('2d');
    appState.carCharts.mfClass = new Chart(ctxMfClass, {
        type: 'bar',
        data: {
            labels: ['Minifúndio (<1)', 'Pequeno (1-4)', 'Médio (4-15)', 'Grande (>=15)'],
            datasets: [{
                label: 'Imóveis',
                data: [minifundioCount, pequenoCount, medioCount, grandeCount],
                backgroundColor: [
                    themeColors.primary + '33',
                    themeColors.accent + '33',
                    themeColors.warning + '33',
                    themeColors.purple + '33'
                ],
                borderColor: [
                    themeColors.primary,
                    themeColors.accent,
                    themeColors.warning,
                    themeColors.purple
                ],
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                x: {
                    ticks: { color: themeColors.textMuted, font: { family: 'Inter', size: 9 } },
                    grid: { color: 'rgba(255,255,255,0.03)' }
                },
                y: {
                    ticks: { color: themeColors.textMuted, font: { family: 'Inter', size: 9 } },
                    grid: { color: 'rgba(255,255,255,0.03)' }
                }
            }
        }
    });
    
    // Gráfico 3: Área Acumulada (Horizontal Bar)
    const ctxAreaStatus = document.getElementById('car-chart-area-status').getContext('2d');
    appState.carCharts.areaStatus = new Chart(ctxAreaStatus, {
        type: 'bar',
        data: {
            labels: ['Analisados', 'Aguardando Análise'],
            datasets: [{
                label: 'Área Acumulada (ha)',
                data: [analyzedArea, awaitingArea],
                backgroundColor: [themeColors.accent + '33', themeColors.warning + '33'],
                borderColor: [themeColors.accent, themeColors.warning],
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            indexAxis: 'y',
            plugins: {
                legend: { display: false }
            },
            scales: {
                x: {
                    ticks: { color: themeColors.textMuted, font: { family: 'Inter', size: 9 } },
                    grid: { color: 'rgba(255,255,255,0.03)' }
                },
                y: {
                    ticks: { color: themeColors.textMuted, font: { family: 'Inter', size: 9 } },
                    grid: { color: 'rgba(255,255,255,0.03)' }
                }
            }
        }
    });
}
