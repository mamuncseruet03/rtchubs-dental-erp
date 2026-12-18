import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'api_client.dart';
import 'auth.dart';
import 'json.dart';
import 'theme.dart';

/// Shows loading / error (with retry) / data for an AsyncValue.
class AsyncBody<T> extends StatelessWidget {
  const AsyncBody({
    super.key,
    required this.value,
    required this.data,
    this.onRetry,
  });
  final AsyncValue<T> value;
  final Widget Function(T data) data;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    return value.when(
      data: data,
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => ErrorView(message: e.toString(), onRetry: onRetry),
    );
  }
}

class ErrorView extends StatelessWidget {
  const ErrorView({super.key, required this.message, this.onRetry});
  final String message;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.cloud_off,
              size: 48,
              color: Theme.of(context).colorScheme.error,
            ),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center),
            if (onRetry != null) ...[
              const SizedBox(height: 12),
              FilledButton.tonal(
                onPressed: onRetry,
                child: const Text('Try again'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.text});
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 48, color: cs.outline),
            const SizedBox(height: 8),
            Text(
              text,
              style: TextStyle(color: cs.outline),
              textAlign: TextAlign.center,
            ),
          ],
        ),
      ),
    );
  }
}

class StatusChip extends StatelessWidget {
  const StatusChip(this.status, {super.key});
  final String status;

  @override
  Widget build(BuildContext context) {
    final c = statusColor(status, Theme.of(context).colorScheme);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: c.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        humanize(status),
        style: TextStyle(color: c, fontSize: 12, fontWeight: FontWeight.w600),
      ),
    );
  }
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key, this.trailing});
  final String text;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 16, 4, 8),
      child: Row(
        children: [
          Expanded(
            child: Text(
              text,
              style: Theme.of(context).textTheme.titleMedium
                  ?.copyWith(fontWeight: FontWeight.w600),
            ),
          ),
          ?trailing,
        ],
      ),
    );
  }
}

class InfoRow extends StatelessWidget {
  const InfoRow(this.label, this.value, {super.key});
  final String label;
  final String? value;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 130,
            child: Text(label, style: TextStyle(color: cs.onSurfaceVariant)),
          ),
          Expanded(
            child: Text((value == null || value!.isEmpty) ? '-' : value!),
          ),
        ],
      ),
    );
  }
}

class CardBox extends StatelessWidget {
  const CardBox({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
  });
  final Widget child;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(padding: padding, child: child),
  );
}

/// Centers content and caps its width on wide screens (web/tablet).
class MaxWidth extends StatelessWidget {
  const MaxWidth({super.key, required this.child, this.width = 900});
  final Widget child;
  final double width;

  @override
  Widget build(BuildContext context) => Align(
    alignment: Alignment.topCenter,
    child: ConstrainedBox(
      constraints: BoxConstraints(maxWidth: width),
      child: child,
    ),
  );
}

void showSnack(BuildContext context, String text, {bool error = false}) {
  final cs = Theme.of(context).colorScheme;
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Text(text),
        backgroundColor: error ? cs.error : null,
        behavior: SnackBarBehavior.floating,
      ),
    );
}

Future<bool> confirm(
  BuildContext context,
  String title,
  String body, {
  String ok = 'Confirm',
}) async {
  final r = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text(title),
      content: Text(body),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(c, false),
          child: const Text('Cancel'),
        ),
        FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(ok)),
      ],
    ),
  );
  return r ?? false;
}

/// Runs an API action, shows a snackbar for the result, returns success.
Future<bool> runAction(
  BuildContext context,
  Future<void> Function() action, {
  String? success,
}) async {
  try {
    await action();
    if (context.mounted && success != null) showSnack(context, success);
    return true;
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
    return false;
  } catch (e) {
    if (context.mounted) showSnack(context, e.toString(), error: true);
    return false;
  }
}

/// Infinite-scrolling list for paginated endpoints.
class PagedList extends StatefulWidget {
  const PagedList({
    super.key,
    required this.fetch,
    required this.itemBuilder,
    this.emptyIcon = Icons.inbox_outlined,
    this.emptyText = 'Nothing here yet',
    this.header,
  });

  /// Returns the items of [page] and the number of pages.
  final Future<(List<Json>, int)> Function(int page) fetch;
  final Widget Function(BuildContext, Json) itemBuilder;
  final IconData emptyIcon;
  final String emptyText;
  final Widget? header;

  @override
  State<PagedList> createState() => PagedListState();
}

class PagedListState extends State<PagedList> {
  final _items = <Json>[];
  int _page = 0;
  int _pages = 1;
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  int _gen = 0;

  /// Reloads from page 1. Give the list a new key instead when filters change.
  Future<void> refresh() async {
    _gen++;
    setState(() {
      _items.clear();
      _page = 0;
      _pages = 1;
      _error = null;
      _loading = false;
    });
    await _load();
  }

  Future<void> _load() async {
    if (_loading || _page >= _pages) return;
    setState(() => _loading = true);
    final gen = _gen;
    try {
      final (items, pages) = await widget.fetch(_page + 1);
      if (!mounted || gen != _gen) return;
      setState(() {
        _items.addAll(items);
        _page += 1;
        _pages = pages < 1 ? 1 : pages;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_items.isEmpty && _loading)
      return const Center(child: CircularProgressIndicator());
    if (_items.isEmpty && _error != null)
      return ErrorView(message: _error!, onRetry: refresh);
    return RefreshIndicator(
      onRefresh: refresh,
      child: NotificationListener<ScrollNotification>(
        onNotification: (n) {
          if (n.metrics.pixels > n.metrics.maxScrollExtent - 300) _load();
          return false;
        },
        child: ListView.builder(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.only(bottom: 96),
          itemCount: _items.length + 1 + (widget.header != null ? 1 : 0),
          itemBuilder: (c, idx) {
            var i = idx;
            if (widget.header != null) {
              if (i == 0) return widget.header!;
              i -= 1;
            }
            if (i < _items.length) return widget.itemBuilder(c, _items[i]);
            if (_items.isEmpty)
              return EmptyState(icon: widget.emptyIcon, text: widget.emptyText);
            if (_loading) {
              return const Padding(
                padding: EdgeInsets.all(16),
                child: Center(child: CircularProgressIndicator()),
              );
            }
            return const SizedBox(height: 8);
          },
        ),
      ),
    );
  }
}

/// Search field that waits for typing to pause.
class SearchBox extends StatefulWidget {
  const SearchBox({super.key, required this.onChanged, this.hint = 'Search'});
  final ValueChanged<String> onChanged;
  final String hint;

  @override
  State<SearchBox> createState() => _SearchBoxState();
}

class _SearchBoxState extends State<SearchBox> {
  Timer? _t;

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      child: TextField(
        decoration: InputDecoration(
          prefixIcon: const Icon(Icons.search),
          hintText: widget.hint,
        ),
        onChanged: (v) {
          _t?.cancel();
          _t = Timer(
            const Duration(milliseconds: 400),
            () => widget.onChanged(v.trim()),
          );
        },
      ),
    );
  }
}

/// Opens a searchable patient chooser; returns the chosen patient.
Future<Json?> pickPatient(BuildContext context) {
  return showModalBottomSheet<Json>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => const _PatientPicker(),
  );
}

class _PatientPicker extends ConsumerStatefulWidget {
  const _PatientPicker();
  @override
  ConsumerState<_PatientPicker> createState() => _PatientPickerState();
}

class _PatientPickerState extends ConsumerState<_PatientPicker> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiProvider);
    return SizedBox(
      height: MediaQuery.of(context).size.height * 0.8,
      child: Column(
        children: [
          const SizedBox(height: 8),
          Text(
            'Choose patient',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          SearchBox(
            hint: 'Name, phone or patient ID',
            onChanged: (v) => setState(() => _q = v),
          ),
          Expanded(
            child: PagedList(
              key: ValueKey(_q),
              fetch: (page) async {
                final r = await api.get(
                  '/api/patients',
                  query: {'page': page, 'limit': 20, 'search': _q},
                );
                return (listFrom(r, ['patients']), totalPagesFrom(r));
              },
              emptyText: 'No patients found',
              itemBuilder: (c, p) => ListTile(
                leading: CircleAvatar(
                  child: Text(personName(p).characters.first),
                ),
                title: Text(personName(p)),
                subtitle: Text('${p.s('patientId')} · ${p.s('phone')}'),
                onTap: () => Navigator.pop(c, p),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
