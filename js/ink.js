// ===== The ink look =====
// Turns every lit material of the 3D game into flat two-tone colour (lit, and a violet-shifted
// shade) and gives players, ball and goal a drawn outline. Import it before any material is made.
// It only changes how things are painted: geometry, cameras and rules stay where they are.
import * as THREE from "./vendor/three.module.min.js";

export const INK = "#141624";
const v3 = c=>{ const q = new THREE.Color(c); return `vec3(${[q.r, q.g, q.b].map(n=> n.toFixed(4)).join()})`; };

// ---------- cel shading for every MeshStandard / MeshLambert material ----------
// The light sums are skipped altogether, which also makes the scene cheaper to draw.
const C = THREE.ShaderChunk, plain = C.opaque_fragment;
C.lights_fragment_begin = C.lights_fragment_maps = C.lights_fragment_end = "";
C.opaque_fragment = `
#if defined( STANDARD ) || defined( LAMBERT )
{
	float nl = 1.0, sh = 1.0;
	#if NUM_DIR_LIGHTS > 0
		nl = dot( normal, directionalLights[ 0 ].direction );
		#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
			if( receiveShadow ) sh = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, 1.0, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
		#endif
	#endif
	float w = fwidth( nl )*.75+.004, lit = min( smoothstep( .08-w, .08+w, nl ), smoothstep( .42, .58, sh ) );
	// natural colour: a little less saturated and less bright than the painted value
	vec3 base = mix( vec3( dot( diffuseColor.rgb, vec3( .2126, .7152, .0722 ) ) ), diffuseColor.rgb, .84 )*.74;
	#ifdef STANDARD
		vec3 eye = isOrthographic ? vec3( 0., 0., 1. ) : normalize( vViewPosition );
		#if NUM_DIR_LIGHTS > 0
			float hot = step( .955, dot( normal, normalize( directionalLights[ 0 ].direction+eye ) ) )*step( roughness, .5 )*lit;
			base = mix( base, vec3( 1. ), hot*.6 );      // a hard glint on boots, lenses and metal
		#endif
	#endif
	outgoingLight = mix( base*${v3("#8588a6")}, base, lit )+totalEmissiveRadiance;
}
#endif
`+plain;

// ---------- outlines: the shape again, pushed out by a few screen pixels, inside out ----------
// Needs an aHull attribute (see hull below): the direction to push, zero for no outline.
export const ink = { px:{ value:2.4 }, res:{ value:new THREE.Vector2(400, 800) } };
export function inkMaterial(ref = 14){
  return new THREE.ShaderMaterial({
    side:THREE.BackSide, clipping:true, uniforms:{ uPx:ink.px, uRes:ink.res, uRef:{ value:ref }, uInk:{ value:new THREE.Color(INK) } },
    vertexShader:`attribute vec3 aHull; uniform float uPx, uRef; uniform vec2 uRes;
      #include <common>
      #include <skinning_pars_vertex>
      #include <clipping_planes_pars_vertex>
      void main(){
        vec3 objectNormal = aHull, transformed = position;
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <skinning_vertex>
        vec4 mv = modelViewMatrix*vec4( transformed, 1. ), clip = projectionMatrix*mv;
        float has = step( .01, dot( aHull, aHull ) ), far = projectionMatrix[ 3 ][ 3 ] > .5 ? 1. : clamp( uRef/max( .1, -mv.z ), .34, 1.25 );
        vec3 n = has > .5 ? normalize( normalMatrix*objectNormal ) : vec3( 0. );
        clip.xy += n.xy/max( length( n.xy ), .35 )*uPx*far*2./uRes*clip.w; clip.z += ( has > .5 ? .0002 : .004 )*clip.w;
        gl_Position = clip; vec4 mvPosition = mv;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader:`uniform vec3 uInk;
      #include <common>
      #include <clipping_planes_pars_fragment>
      void main(){
      vec4 diffuseColor = vec4( uInk, 1. );
      #include <clipping_planes_fragment>
      gl_FragColor = diffuseColor;
      #include <colorspace_fragment>
    }`,
  });
}
// Normals for a triangle soup: rounded inside a form and sharp at real corners, and the outline's
// push directions. skip(triangle) leaves a triangle without an outline.
export function smooth(P, count, crease = .55, skip){
  const N = new Float32Array(count*3), H = new Float32Array(count*3), F = new Float32Array(count), at = new Map();
  for(let i=0;i<count;i+=3){
    const o = i*3, ux = P[o+3]-P[o], uy = P[o+4]-P[o+1], uz = P[o+5]-P[o+2], wx = P[o+6]-P[o], wy = P[o+7]-P[o+1], wz = P[o+8]-P[o+2];
    const x = uy*wz-uz*wy, y = uz*wx-ux*wz, z = ux*wy-uy*wx, l = Math.hypot(x, y, z) || 1, f = o/3;
    F[f] = x/l; F[f+1] = y/l; F[f+2] = z/l;
    for(let k=0;k<3;k++){ const q = o+k*3, key = Math.round(P[q]*2e3)*4e10+Math.round(P[q+1]*2e3)*2e5+Math.round(P[q+2]*2e3), a = at.get(key); if(a) a.push(i+k); else at.set(key, [i+k]); }
  }
  for(const list of at.values()){
    let hx = 0, hy = 0, hz = 0;
    for(const a of list){ const f = a-a%3; hx += F[f]; hy += F[f+1]; hz += F[f+2]; }
    const hl = Math.hypot(hx, hy, hz) || 1;
    for(const a of list){
      const f = a-a%3; let x = 0, y = 0, z = 0;
      for(const b of list){ const g = b-b%3; if(F[f]*F[g]+F[f+1]*F[g+1]+F[f+2]*F[g+2] > crease){ x += F[g]; y += F[g+1]; z += F[g+2]; } }
      const l = Math.hypot(x, y, z) || 1; N[a*3] = x/l; N[a*3+1] = y/l; N[a*3+2] = z/l;
      if(!(skip && skip((a-a%3)/3))){ H[a*3] = hx/hl; H[a*3+1] = hy/hl; H[a*3+2] = hz/hl; }
    }
  }
  return { N, H };
}
// adds the outline to a plain mesh made of loose triangles
const still = inkMaterial();
export function outline(mesh, crease){
  const g = mesh.geometry, { N, H } = smooth(g.attributes.position.array, g.attributes.position.count, crease);
  g.setAttribute("normal", new THREE.BufferAttribute(N, 3)); g.setAttribute("aHull", new THREE.BufferAttribute(H, 3));
  const o = new THREE.Mesh(g, still); o.frustumCulled = mesh.frustumCulled; mesh.add(o); return mesh;
}
