import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/auth.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/widgets.dart';
import 'patient_detail_screen.dart';

const _bloodGroups = [
  'A_POSITIVE',
  'A_NEGATIVE',
  'B_POSITIVE',
  'B_NEGATIVE',
  'AB_POSITIVE',
  'AB_NEGATIVE',
  'O_POSITIVE',
  'O_NEGATIVE',
];

String bloodLabel(String v) =>
    v.replaceAll('_POSITIVE', '+').replaceAll('_NEGATIVE', '-');

/// Create (no id) or edit (id) a patient.
class PatientFormScreen extends ConsumerStatefulWidget {
  const PatientFormScreen({super.key, this.id});
  final String? id;

  @override
  ConsumerState<PatientFormScreen> createState() => _PatientFormScreenState();
}

class _PatientFormScreenState extends ConsumerState<PatientFormScreen> {
  final _form = GlobalKey<FormState>();
  final _c = <String, TextEditingController>{
    for (final k in [
      'firstName',
      'lastName',
      'phone',
      'alternatePhone',
      'email',
      'age',
      'address',
      'city',
      'state',
      'pincode',
      'occupation',
      'referredBy',
      'emergencyContactName',
      'emergencyContactPhone',
      'emergencyContactRelation',
      'drugAllergies',
      'currentMedications',
      'otherConditions',
    ])
      k: TextEditingController(),
  };
  String? _gender;
  String? _blood;
  DateTime? _dob;
  final _flags = <String, bool>{
    'hasAllergies': false,
    'hasDiabetes': false,
    'hasHypertension': false,
    'hasHeartDisease': false,
    'hasBleedingDisorder': false,
    'hasAsthma': false,
    'isPregnant': false,
  };
  bool _loading = false;
  bool _busy = false;

  bool get _editing => widget.id != null;

  @override
  void initState() {
    super.initState();
    if (_editing) _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final p = await ref.read(patientProvider(widget.id!).future);
      for (final e in _c.entries) {
        if (p[e.key] != null) e.value.text = p.s(e.key);
      }
      final mh = p.m('medicalHistory');
      _c['drugAllergies']!.text = mh.s('drugAllergies');
      _c['currentMedications']!.text = mh.s('currentMedications');
      _c['otherConditions']!.text = mh.s('otherConditions');
      for (final k in _flags.keys) {
        _flags[k] = mh.b(k);
      }
      _gender = p.sn('gender');
      _blood = p.sn('bloodGroup');
      _dob = p.d('dateOfBirth');
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    for (final c in _c.values) {
      c.dispose();
    }
    super.dispose();
  }

  String? _t(String k) {
    final v = _c[k]!.text.trim();
    return v.isEmpty ? null : v;
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    final body = <String, dynamic>{
      for (final k in [
        'firstName',
        'lastName',
        'phone',
        'alternatePhone',
        'email',
        'address',
        'city',
        'state',
        'pincode',
        'occupation',
        'referredBy',
        'emergencyContactName',
        'emergencyContactPhone',
        'emergencyContactRelation',
      ])
        k: _t(k),
      'age': int.tryParse(_c['age']!.text.trim()),
      'gender': _gender,
      'bloodGroup': _blood,
      'dateOfBirth': _dob == null ? null : Fmt.apiDate(_dob!),
      'medicalHistory': {
        ..._flags,
        'drugAllergies': _t('drugAllergies'),
        'currentMedications': _t('currentMedications'),
        'otherConditions': _t('otherConditions'),
      },
    };
    final api = ref.read(apiProvider);
    String? newId;
    final ok = await runAction(context, () async {
      if (_editing) {
        await api.put('/api/patients/${widget.id}', body);
      } else {
        final r = asMap(await api.post('/api/patients', body));
        newId = r.sn('id') ?? r.m('patient').sn('id');
      }
    }, success: _editing ? 'Patient updated' : 'Patient added');
    if (!mounted) return;
    setState(() => _busy = false);
    if (!ok) return;
    if (_editing) {
      ref.invalidate(patientProvider(widget.id!));
      context.pop();
    } else if (newId != null) {
      context.go('/patients/$newId');
    } else {
      context.pop();
    }
  }

  Widget _field(
    String k,
    String label, {
    TextInputType? type,
    bool required = false,
    int lines = 1,
  }) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextFormField(
        controller: _c[k],
        keyboardType: type,
        maxLines: lines,
        decoration: InputDecoration(labelText: required ? '$label *' : label),
        validator: required
            ? (v) => (v == null || v.trim().isEmpty) ? 'Required' : null
            : null,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(_editing ? 'Edit patient' : 'New patient')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Form(
              key: _form,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  MaxWidth(
                    width: 640,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const SectionTitle('Basic details'),
                        Row(
                          children: [
                            Expanded(
                              child: _field(
                                'firstName',
                                'First name',
                                required: true,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: _field(
                                'lastName',
                                'Last name',
                                required: true,
                              ),
                            ),
                          ],
                        ),
                        _field(
                          'phone',
                          'Phone',
                          type: TextInputType.phone,
                          required: true,
                        ),
                        Row(
                          children: [
                            Expanded(
                              child: _field(
                                'age',
                                'Age',
                                type: TextInputType.number,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Padding(
                                padding: const EdgeInsets.only(bottom: 12),
                                child: DropdownButtonFormField<String>(
                                  initialValue: _gender,
                                  decoration: const InputDecoration(
                                    labelText: 'Gender',
                                  ),
                                  items: [
                                    for (final g in ['MALE', 'FEMALE', 'OTHER'])
                                      DropdownMenuItem(
                                        value: g,
                                        child: Text(humanize(g)),
                                      ),
                                  ],
                                  onChanged: (v) => setState(() => _gender = v),
                                ),
                              ),
                            ),
                          ],
                        ),
                        Row(
                          children: [
                            Expanded(
                              child: Padding(
                                padding: const EdgeInsets.only(bottom: 12),
                                child: DropdownButtonFormField<String>(
                                  initialValue: _blood,
                                  decoration: const InputDecoration(
                                    labelText: 'Blood group',
                                  ),
                                  items: [
                                    for (final b in _bloodGroups)
                                      DropdownMenuItem(
                                        value: b,
                                        child: Text(bloodLabel(b)),
                                      ),
                                  ],
                                  onChanged: (v) => setState(() => _blood = v),
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Padding(
                                padding: const EdgeInsets.only(bottom: 12),
                                child: OutlinedButton.icon(
                                  style: OutlinedButton.styleFrom(
                                    minimumSize: const Size.fromHeight(44),
                                  ),
                                  icon: const Icon(
                                    Icons.cake_outlined,
                                    size: 18,
                                  ),
                                  label: Text(
                                    _dob == null
                                        ? 'Date of birth'
                                        : Fmt.date(_dob),
                                  ),
                                  onPressed: () async {
                                    final d = await showDatePicker(
                                      context: context,
                                      initialDate: _dob ?? DateTime(1990),
                                      firstDate: DateTime(1900),
                                      lastDate: DateTime.now(),
                                    );
                                    if (d != null) setState(() => _dob = d);
                                  },
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SectionTitle('Contact'),
                        _field(
                          'email',
                          'Email',
                          type: TextInputType.emailAddress,
                        ),
                        _field(
                          'alternatePhone',
                          'Alternate phone',
                          type: TextInputType.phone,
                        ),
                        _field('address', 'Address', lines: 2),
                        Row(
                          children: [
                            Expanded(child: _field('city', 'City')),
                            const SizedBox(width: 12),
                            Expanded(child: _field('state', 'State')),
                            const SizedBox(width: 12),
                            Expanded(child: _field('pincode', 'Postcode')),
                          ],
                        ),
                        _field('occupation', 'Occupation'),
                        _field('referredBy', 'Referred by'),
                        const SectionTitle('Emergency contact'),
                        _field('emergencyContactName', 'Name'),
                        Row(
                          children: [
                            Expanded(
                              child: _field(
                                'emergencyContactPhone',
                                'Phone',
                                type: TextInputType.phone,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: _field(
                                'emergencyContactRelation',
                                'Relation',
                              ),
                            ),
                          ],
                        ),
                        const SectionTitle('Medical history'),
                        Wrap(
                          spacing: 6,
                          runSpacing: 6,
                          children: [
                            for (final e in _flags.entries)
                              FilterChip(
                                label: Text(
                                  humanize(
                                    e.key
                                        .replaceFirst(RegExp(r'^(has|is)'), '')
                                        .replaceAllMapped(
                                          RegExp(r'([a-z])([A-Z])'),
                                          (m) => '${m[1]} ${m[2]}',
                                        ),
                                  ),
                                ),
                                selected: e.value,
                                onSelected: (v) =>
                                    setState(() => _flags[e.key] = v),
                              ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        _field('drugAllergies', 'Drug allergies'),
                        _field('currentMedications', 'Current medications'),
                        _field('otherConditions', 'Other conditions', lines: 2),
                        const SizedBox(height: 8),
                        FilledButton(
                          onPressed: _busy ? null : _save,
                          style: FilledButton.styleFrom(
                            minimumSize: const Size.fromHeight(48),
                          ),
                          child: Text(
                            _editing ? 'Save changes' : 'Add patient',
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
    );
  }
}
