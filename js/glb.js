/* Drift-Simulator – kleiner Lader für glTF-Binärdateien (.glb), wie Blender sie exportiert.
 * Eigener Code statt des GLTFLoader von three.js: Den gibt es für r159 nur als ES-Modul.
 * Kann: Knoten mit Verschiebung, Drehung, Skalierung oder Matrix; Dreiecksnetze mit Position, Normale, UV, Farbe;
 * Materialien mit Grundfarbe, Farbtextur, Metall, Rauheit, Leuchten, Transparenz und Klarlack.
 * Kann nicht: Animationen, Skelette, Morphs, Draco, weitere Texturen (Normalen, Rauheit). Im Export abschalten.
 * DS.loadGLB(url) liefert ein Promise mit einer THREE.Group. Namen der Blender-Objekte bleiben erhalten. */
(function (DS) {
  'use strict';
  const THREE = window.THREE;
  const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const ATTR = { POSITION: 'position', NORMAL: 'normal', TEXCOORD_0: 'uv', COLOR_0: 'color' };

  function parse(buf) {
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('keine GLB-Datei');
    let json = null, bin = null, off = 12;
    while (off < buf.byteLength) {
      const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
      if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
      else if (type === 0x004E4942) bin = buf.slice(off + 8, off + 8 + len);
      off += 8 + len;
    }
    return { json: json, bin: bin };
  }

  function build(gl, bin) {
    const views = gl.bufferViews || [];
    function viewBytes(i) { const v = views[i]; return new Uint8Array(bin, v.byteOffset || 0, v.byteLength); }
    function accessor(i) {
      const a = gl.accessors[i], T = TYPES[a.componentType], n = SIZES[a.type], count = a.count * n;
      const out = new T(count);
      if (a.bufferView === undefined) return { array: out, size: n, norm: !!a.normalized };
      const v = views[a.bufferView], base = (v.byteOffset || 0) + (a.byteOffset || 0);
      const item = n * T.BYTES_PER_ELEMENT, stride = v.byteStride || item;
      if (stride === item) out.set(new T(bin.slice(base, base + count * T.BYTES_PER_ELEMENT)));
      else for (let k = 0; k < a.count; k++) out.set(new T(bin.slice(base + k * stride, base + k * stride + item)), k * n);
      return { array: out, size: n, norm: !!a.normalized };
    }

    const textures = (gl.textures || []).map(function (t) {
      const img = gl.images[t.source], tex = new THREE.Texture();
      tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4;
      const url = URL.createObjectURL(new Blob([viewBytes(img.bufferView)], { type: img.mimeType }));
      const el = new Image();
      tex.ready = el.decode ? (el.src = url, el.decode()) : new Promise(function (ok) { el.onload = ok; el.src = url; });
      tex.ready = tex.ready.then(function () { tex.image = el; tex.needsUpdate = true; URL.revokeObjectURL(url); });
      return tex;
    });

    const materials = (gl.materials || []).map(function (m) {
      const pbr = m.pbrMetallicRoughness || {}, ext = m.extensions || {}, c = pbr.baseColorFactor || [1, 1, 1, 1];
      const cc = ext.KHR_materials_clearcoat;
      const o = {
        name: m.name || '', color: new THREE.Color().setRGB(c[0], c[1], c[2]),
        metalness: pbr.metallicFactor === undefined ? 1 : pbr.metallicFactor,
        roughness: pbr.roughnessFactor === undefined ? 1 : pbr.roughnessFactor,
        side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide
      };
      if (pbr.baseColorTexture) o.map = textures[pbr.baseColorTexture.index];
      if (m.emissiveFactor) {
        o.emissive = new THREE.Color().setRGB(m.emissiveFactor[0], m.emissiveFactor[1], m.emissiveFactor[2]);
        if (ext.KHR_materials_emissive_strength) o.emissiveIntensity = ext.KHR_materials_emissive_strength.emissiveStrength;
      }
      if (m.alphaMode === 'BLEND') { o.transparent = true; o.opacity = c[3]; o.depthWrite = false; }
      else if (m.alphaMode === 'MASK') o.alphaTest = m.alphaCutoff === undefined ? 0.5 : m.alphaCutoff;
      if (cc) { o.clearcoat = cc.clearcoatFactor || 0; o.clearcoatRoughness = cc.clearcoatRoughnessFactor || 0; }
      return cc ? new THREE.MeshPhysicalMaterial(o) : new THREE.MeshStandardMaterial(o);
    });
    const fallback = new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.8 });

    const meshes = (gl.meshes || []).map(function (me) {
      return me.primitives.map(function (p) {
        const geo = new THREE.BufferGeometry();
        for (const k in p.attributes) {
          if (!ATTR[k]) continue;
          const a = accessor(p.attributes[k]);
          geo.setAttribute(ATTR[k], new THREE.BufferAttribute(a.array, a.size, a.norm));
        }
        if (p.indices !== undefined) geo.setIndex(new THREE.BufferAttribute(accessor(p.indices).array, 1));
        if (!geo.attributes.normal) geo.computeVertexNormals();
        let mat = p.material === undefined ? fallback : materials[p.material];
        if (geo.attributes.color && !mat.vertexColors) { mat = mat.clone(); mat.vertexColors = true; }
        return { geo: geo, mat: mat };
      });
    });

    const M = new THREE.Matrix4();
    function node(i) {
      const n = gl.nodes[i], g = new THREE.Group();
      g.name = n.name || '';
      if (n.matrix) { M.fromArray(n.matrix); M.decompose(g.position, g.quaternion, g.scale); }
      if (n.translation) g.position.fromArray(n.translation);
      if (n.rotation) g.quaternion.fromArray(n.rotation);
      if (n.scale) g.scale.fromArray(n.scale);
      if (n.mesh !== undefined) meshes[n.mesh].forEach(function (pr) {
        const mesh = new THREE.Mesh(pr.geo, pr.mat);
        mesh.name = g.name; mesh.castShadow = true;
        g.add(mesh);
      });
      (n.children || []).forEach(function (c) { g.add(node(c)); });
      return g;
    }
    const root = new THREE.Group(), sc = gl.scenes[gl.scene || 0];
    sc.nodes.forEach(function (i) { root.add(node(i)); });
    return Promise.all(textures.map(function (t) { return t.ready; })).then(function () { return root; });
  }

  DS.loadGLB = function (url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(url + ': ' + r.status);
      return r.arrayBuffer();
    }).then(function (buf) { const f = parse(buf); return build(f.json, f.bin); });
  };
})(window.DS = window.DS || {});
