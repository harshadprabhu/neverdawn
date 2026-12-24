import * as THREE from 'three';

/**
 * How bodies bend. The usual way averages where each bone would put a point, straight through the joint: with
 * an arm over the head the shoulder folds flat like paper and the elbow gets a corner. Here the turns of the
 * bones are averaged instead (dual quaternions), so a point travels round the joint and the body keeps its
 * volume; all the way round would puff the ribs out, so it is mixed with the usual way. It takes the place of
 * three.js's own skinning, shadows included, for everyone on stage.
 * (Bones may be scaled, but evenly: ours are.)
 */
const ROUND = 0.35;
const C = THREE.ShaderChunk as Record<string, string>;
C.skinning_pars_vertex = C.skinning_pars_vertex.replace(/#endif\s*$/, `
	vec4 turnOf( const in mat3 m ) {
		float t = m[0][0] + m[1][1] + m[2][2];
		vec4 q;
		if ( t > 0.0 ) q = vec4( m[1][2] - m[2][1], m[2][0] - m[0][2], m[0][1] - m[1][0], t + 1.0 );
		else if ( m[0][0] > m[1][1] && m[0][0] > m[2][2] ) q = vec4( 1.0 + m[0][0] - m[1][1] - m[2][2], m[0][1] + m[1][0], m[2][0] + m[0][2], m[1][2] - m[2][1] );
		else if ( m[1][1] > m[2][2] ) q = vec4( m[0][1] + m[1][0], 1.0 + m[1][1] - m[0][0] - m[2][2], m[1][2] + m[2][1], m[2][0] - m[0][2] );
		else q = vec4( m[2][0] + m[0][2], m[1][2] + m[2][1], 1.0 + m[2][2] - m[0][0] - m[1][1], m[0][1] - m[1][0] );
		return normalize( q );
	}
	void addBone( const in mat4 m, const in float w, inout vec4 turn, inout vec4 shift, inout float size ) {
		if ( w <= 0.0 ) return;
		float k = length( m[0].xyz );
		vec4 q = turnOf( mat3( m ) / k );
		if ( dot( q, turn ) < 0.0 ) q = - q;
		vec3 t = m[3].xyz;
		turn += w * q;
		shift += 0.5 * w * vec4( t * q.w + cross( t, q.xyz ), - dot( t, q.xyz ) );
		size += w * k;
	}
	vec3 turned( const in vec4 q, const in vec3 v ) {
		return v + 2.0 * cross( q.xyz, cross( q.xyz, v ) + q.w * v );
	}

#endif
`);
C.skinbase_vertex = C.skinbase_vertex.replace(/#endif\s*$/, `
	vec4 boneTurn = vec4( 0.0 ), boneShift = vec4( 0.0 );
	float boneSize = 0.0;
	addBone( boneMatX, skinWeight.x, boneTurn, boneShift, boneSize );
	addBone( boneMatY, skinWeight.y, boneTurn, boneShift, boneSize );
	addBone( boneMatZ, skinWeight.z, boneTurn, boneShift, boneSize );
	addBone( boneMatW, skinWeight.w, boneTurn, boneShift, boneSize );
	float boneUnit = 1.0 / max( length( boneTurn ), 1e-6 );
	boneTurn *= boneUnit;
	boneShift *= boneUnit;

#endif
`);
C.skinnormal_vertex = `
#ifdef USE_SKINNING

	objectNormal = ( bindMatrixInverse * vec4( turned( boneTurn, ( bindMatrix * vec4( objectNormal, 0.0 ) ).xyz ), 0.0 ) ).xyz;

	#ifdef USE_TANGENT

		objectTangent = ( bindMatrixInverse * vec4( turned( boneTurn, ( bindMatrix * vec4( objectTangent, 0.0 ) ).xyz ), 0.0 ) ).xyz;

	#endif

#endif
`;
C.skinning_vertex = `
#ifdef USE_SKINNING

	vec3 skinVertex = ( bindMatrix * vec4( transformed, 1.0 ) ).xyz * boneSize;
	skinVertex = turned( boneTurn, skinVertex ) + 2.0 * ( boneTurn.w * boneShift.xyz - boneShift.w * boneTurn.xyz + cross( boneTurn.xyz, boneShift.xyz ) );
	vec4 straight = bindMatrix * vec4( transformed, 1.0 );
	straight = boneMatX * straight * skinWeight.x + boneMatY * straight * skinWeight.y + boneMatZ * straight * skinWeight.z + boneMatW * straight * skinWeight.w;
	skinVertex = mix( straight.xyz, skinVertex, ${ROUND.toFixed(2)} );
	transformed = ( bindMatrixInverse * vec4( skinVertex, 1.0 ) ).xyz;

#endif
`;
