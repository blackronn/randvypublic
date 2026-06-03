import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import MapView, { Marker, PROVIDER_DEFAULT } from 'react-native-maps';
import { OSMTileLayer, OSM_ATTRIBUTION } from './OSMTileLayer';

export interface MiniMapPreviewProps {
  latitude: number;
  longitude: number;
  title?: string;
  style?: StyleProp<ViewStyle>;
}

export function MiniMapPreview({ latitude, longitude, title, style }: MiniMapPreviewProps) {
  return (
    <View style={[styles.wrap, style]}>
      <MapView
        provider={PROVIDER_DEFAULT}
        style={StyleSheet.absoluteFillObject}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        // mapType="none" → Google/Apple base layer kapansın, sadece OSM tile'ı görünür
        mapType="none"
        initialRegion={{
          latitude,
          longitude,
          latitudeDelta: 0.005,
          longitudeDelta: 0.005,
        }}
      >
        <OSMTileLayer />
        <Marker coordinate={{ latitude, longitude }} title={title} />
      </MapView>
      <View style={styles.attribution}>
        <Text style={styles.attributionText}>{OSM_ATTRIBUTION}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', height: '100%', overflow: 'hidden' },
  attribution: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    backgroundColor: 'rgba(255,255,255,0.75)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 3,
  },
  attributionText: { fontSize: 8, color: '#374151' },
});
